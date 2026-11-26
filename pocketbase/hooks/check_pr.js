/// <reference path="../pb_data/types.d.ts" />
/**
 * LEADS PARADOS + ESTADO DO AVISO AO VENDEDOR (26/11)
 *
 * O dono pediu: "verifique se tem leads parados e envie alerta nos celulares
 * dos vendedores".
 *
 * Aqui só se LÊ, para eu saber o tamanho antes de agir:
 *   1. leads SEM DONO (ninguém atende);
 *   2. leads com dono e SEM nenhuma resposta nossa depois de X horas (parados);
 *   3. a configuração atual de apresentação por vendedor;
 *   4. o status do template na Meta (para saber se dá para enviar).
 *
 * GET /backend/v1/check/parados
 */
routerAdd(
  'GET',
  '/backend/v1/check/parados',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    const app = $app
    const out = { ok: true, por_vendedor: {}, exemplos: [] }

    const nomes = {}
    try {
      for (const u of app.findRecordsByFilter('users', '', '', 400, 0)) {
        nomes[u.id] = String(u.get('name') || u.get('email') || '')
      }
    } catch (e0) {}

    // ---------- leads ----------
    var leads = []
    try {
      leads = app.findRecordsByFilter(
        app.findCollectionByNameOrId('crm_leads'),
        'fixture=false',
        '-created',
        3000,
        0,
      )
    } catch (e1) {
      out.erro = String(e1).slice(0, 140)
      return e.json(200, out)
    }
    out.total_leads = leads.length

    // ---------- conversas: a última mensagem de cada lead ----------
    // (para saber se o vendedor respondeu)
    const ultimaPorLead = {}
    try {
      const msgs = app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_mensagens'),
        'fixture=false',
        '-enviada_em',
        3000,
        0,
      )
      for (const m of msgs) {
        const lid = String(m.get('lead') || '')
        if (lid === '') continue
        if (ultimaPorLead[lid] === undefined) {
          ultimaPorLead[lid] = {
            direcao: String(m.get('direcao') || ''),
            quando: String(m.get('enviada_em') || ''),
            autor: String(m.get('autor') || ''),
          }
        }
      }
    } catch (e2) {}

    const agora = Date.now()
    var semDono = 0
    var parados = 0
    const porVend = {}

    for (const l of leads) {
      const dono = String(l.get('owner_id') || '')
      const etapa = String(l.get('status') || '')
      if (etapa === 'finalizado' || etapa === 'descartado') continue

      if (dono === '') {
        semDono++
        if (out.exemplos.length < 10) {
          out.exemplos.push({
            tipo: 'SEM DONO',
            nome: String(l.get('nome') || '').slice(0, 18),
            etapa: etapa,
            quando: String(l.get('created') || '').slice(0, 16),
          })
        }
        continue
      }

      // está parado? a última mensagem é do CLIENTE (nós não respondemos)
      const u = ultimaPorLead[l.id]
      var parado = false
      var horas = 0
      if (u) {
        const t = new Date(String(u.quando).replace(' ', 'T')).getTime()
        if (t > 0) horas = Math.round((agora - t) / 3600000)
        if (u.direcao === 'entrada' && horas >= 4) parado = true
      } else {
        // nunca houve mensagem: conta pela criação do lead
        const t2 = new Date(String(l.get('created') || '').replace(' ', 'T')).getTime()
        if (t2 > 0) horas = Math.round((agora - t2) / 3600000)
        if (horas >= 4) parado = true
      }

      if (parado) {
        parados++
        const quem = nomes[dono] || '(?)'
        if (!porVend[quem]) porVend[quem] = { total: 0, mais_antigo_h: 0 }
        porVend[quem].total++
        if (horas > porVend[quem].mais_antigo_h) porVend[quem].mais_antigo_h = horas
        if (out.exemplos.length < 20) {
          out.exemplos.push({
            tipo: 'PARADO',
            nome: String(l.get('nome') || '').slice(0, 18),
            dono: quem,
            etapa: etapa,
            horas: horas,
          })
        }
      }
    }

    out.leads_sem_dono = semDono
    out.leads_parados = parados
    out.por_vendedor = porVend

    // ---------- configuração do aviso ----------
    out.conexoes = []
    try {
      for (const c of app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_conexoes'),
        "papel='vendedor' && ativo=true && fixture=false",
        '',
        20,
        0,
      )) {
        out.conexoes.push({
          id: c.id,
          nome: String(c.get('nome_exibicao') || ''),
          numero: String(c.get('numero') || ''),
          apresentacao_ativa: c.get('apresentacao_ativa') === true,
          modelo: String(c.get('modelo_apresentacao_vendedor') || ''),
        })
      }
    } catch (e3) {}

    // ---------- admin: autorização e preços ----------
    var cfg = null
    try {
      for (const v of app.findRecordsByFilter('admin_config', '', '', 200, 0)) {
        if (!cfg || Number(v.get('versao') || 0) > Number(cfg.get('versao') || 0)) cfg = v
      }
    } catch (e4) {}
    if (cfg) {
      out.gestao = {
        versao: Number(cfg.get('versao') || 0),
        aviso_vendedor_ativo: cfg.get('aviso_vendedor_ativo') !== false,
        preco_utilidade: Number(cfg.get('preco_utilidade') || 0),
        preco_marketing: Number(cfg.get('preco_marketing') || 0),
      }
    }

    // ---------- template aprovado na Meta? ----------
    out.template = { nome: 'haisan_apresentacao_vendedor', status: '(nao consultado)' }
    var central = null
    try {
      const cs = app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_conexoes'),
        "papel='central' && ativo=true",
        '',
        1,
        0,
      )
      if (cs.length > 0) central = cs[0]
    } catch (e5) {}

    if (central) {
      var chave = ''
      try {
        const nk = String(central.get('nome_segredo_chave') || '')
        if (nk !== '') chave = String($secrets.get(nk) || '')
        if (chave === '') chave = String($secrets.get('DAPI_USER_KEY') || '')
      } catch (e6) {}
      const sessao = String(central.get('connection_id') || '')
      out.template.sessao_presente = sessao !== ''
      out.template.chave_presente = chave !== ''
      if (chave !== '' && sessao !== '') {
        try {
          const r = $http.send({
            url:
              'https://api.d-api.cloud/api/v1/connections/cloud-api/' +
              encodeURIComponent(sessao) +
              '/templates',
            method: 'GET',
            headers: { Authorization: chave, Accept: 'application/json' },
            timeout: 22,
          })
          var corpo = r.body
          if (Array.isArray(corpo)) corpo = String.fromCharCode.apply(null, corpo)
          out.template.http = Number(r.statusCode || 0)
          var lista = []
          try {
            const d = JSON.parse(String(corpo))
            lista = Array.isArray(d) ? d : d.data || d.templates || []
          } catch (eP) {
            out.template.corpo = String(corpo).slice(0, 160)
          }
          out.template.lista = []
          for (const m of lista) {
            const nm = String(m.name || m.nome || '')
            const st = String(m.status || m.estado || '')
            if (nm !== '') out.template.lista.push({ nome: nm, status: st })
            if (nm === 'haisan_apresentacao_vendedor') {
              out.template.status = st
              out.template.categoria = String(m.category || m.categoria || '')
              out.template.idioma = String(m.language || m.idioma || '')
            }
          }
        } catch (e7) {
          out.template.erro = String(e7).slice(0, 140)
        }
      }
    }

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
