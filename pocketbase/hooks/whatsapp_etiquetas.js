/// <reference path="../pb_data/types.d.ts" />
/**
 * Etiquetas nas conversas (pedido da Sabrina, 25/11/2026: "tem como criar uma
 * função dos vendedores colocar etiqueta nas conversas? porque está se perdendo
 * muita mensagem"). Feito pelo consultor em 30/11. Migração 0199.
 *
 * Rotas (login obrigatório):
 *   GET  /backend/v1/whatsapp/etiquetas
 *        catálogo da empresa ativa + `pode_marcar` e `pode_gerir` (read_conversas)
 *   POST /backend/v1/whatsapp/etiquetas
 *        { acao: 'criar', nome, cor }  → cria (ou devolve a que já existe)
 *        { acao: 'apagar', id }        → tira do catálogo (ativa=false; só gestão)
 *   POST /backend/v1/whatsapp/conversas/{id}/etiquetas
 *        { etiqueta, marcar: true|false, conversas: [ids da mesma linha] }
 *
 * Quem faz o quê:
 *   - ver: `read_conversas` (como a tela de Conversas);
 *   - criar e colocar/tirar: ação de gravação de conversa ou lead
 *     (`reply_conversas`, `write_leads`, `manage_leads`, `manage_atendimento`)
 *     ou cargo de gestão. A agência (só visualiza, SPEC-4-003) e o leitor: 403;
 *   - apagar do catálogo: `manage_leads`, `manage_atendimento` ou cargo de gestão.
 * Empresa: X-Empresa só vale com grant daquela empresa (dono '*' pode qualquer
 * uma); etiqueta e conversa têm de ser da empresa ativa. Teste (fixture) e
 * real nunca se misturam. A conversa só é marcada se a pessoa pode vê-la, com a
 * mesma regra da lista de conversas (whatsapp_conversas.js).
 * JSVM: lógica INLINE em cada rota (o callback não enxerga o topo do arquivo).
 */

routerAdd(
  'GET',
  '/backend/v1/whatsapp/etiquetas',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    function lerLista(raw) {
      let out = []
      try {
        if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number') {
          out = JSON.parse(String.fromCharCode.apply(null, raw))
        } else if (typeof raw === 'string') {
          out = JSON.parse(raw)
        } else {
          out = raw || []
        }
      } catch (err) {}
      return Array.isArray(out) ? out : []
    }
    const hoje = new Date().toISOString().slice(0, 10)
    var meus = []
    try {
      meus = $app.findRecordsByFilter(
        'access_grants',
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )
    } catch (eG) {}
    var acoes = []
    var papeis = []
    var ehDono = false
    var empGrant = []
    for (const g of meus) {
      const de = String(g.get('valid_from') || '')
      const ate = String(g.get('valid_until') || '')
      if (de !== '' && de.slice(0, 10) > hoje) continue
      if (ate !== '' && ate.slice(0, 10) < hoje) continue
      for (const a of lerLista(g.get('actions'))) if (acoes.indexOf(a) < 0) acoes.push(a)
      const r = String(g.get('role') || '')
      if (r !== '' && papeis.indexOf(r) < 0) papeis.push(r)
      if (lerLista(g.get('scope_accounts')).indexOf('*') >= 0) ehDono = true
      const eg = String(g.get('empresa') || '')
      if (eg !== '' && empGrant.indexOf(eg) < 0) empGrant.push(eg)
    }
    if (acoes.indexOf('read_conversas') < 0) {
      return e.json(403, { ok: false, erro: 'sem permissão para ler conversas (read_conversas)' })
    }
    var empresa = ''
    var pedida = ''
    try {
      pedida = String(e.request.header.get('X-Empresa') || '')
    } catch (eH) {}
    if (pedida !== '') {
      if (!ehDono && empGrant.indexOf(pedida) < 0) {
        return e.json(403, { ok: false, erro: 'sem acesso a esta empresa' })
      }
      empresa = pedida
    } else if (empGrant.length > 0) {
      empresa = empGrant[0]
    } else {
      try {
        const es = $app.findRecordsByFilter('empresas', 'ativa=true', '', 1, 0)
        if (es.length > 0) empresa = es[0].id
      } catch (eE) {}
    }
    var email = ''
    try {
      email = String($app.findRecordById('users', e.auth.id).get('email') || '')
    } catch (eU) {}
    const ehFixture = email.toLowerCase().indexOf('fixture') >= 0
    const gestao = papeis.indexOf('management') >= 0 || papeis.indexOf('gestao') >= 0
    const podeMarcar =
      gestao ||
      acoes.indexOf('reply_conversas') >= 0 ||
      acoes.indexOf('write_leads') >= 0 ||
      acoes.indexOf('manage_leads') >= 0 ||
      acoes.indexOf('manage_atendimento') >= 0
    const podeGerir =
      gestao || acoes.indexOf('manage_leads') >= 0 || acoes.indexOf('manage_atendimento') >= 0

    var itens = []
    if (empresa !== '') {
      try {
        const rs = $app.findRecordsByFilter(
          'whatsapp_etiquetas',
          "empresa='" +
            empresa.replace(/'/g, '') +
            "' && ativa=true && fixture=" +
            (ehFixture ? 'true' : 'false'),
          '',
          200,
          0,
        )
        for (const r of rs) {
          itens.push({
            id: r.id,
            nome: String(r.get('nome') || ''),
            cor: String(r.get('cor') || 'cinza'),
          })
        }
      } catch (eL) {}
    }
    itens.sort(function (a, b) {
      return a.nome.toLowerCase().localeCompare(b.nome.toLowerCase())
    })
    return e.json(200, {
      ok: true,
      empresa: empresa,
      itens: itens,
      pode_marcar: podeMarcar,
      pode_gerir: podeGerir,
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/whatsapp/etiquetas',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    function lerLista(raw) {
      let out = []
      try {
        if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number') {
          out = JSON.parse(String.fromCharCode.apply(null, raw))
        } else if (typeof raw === 'string') {
          out = JSON.parse(raw)
        } else {
          out = raw || []
        }
      } catch (err) {}
      return Array.isArray(out) ? out : []
    }
    const hoje = new Date().toISOString().slice(0, 10)
    var meus = []
    try {
      meus = $app.findRecordsByFilter(
        'access_grants',
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )
    } catch (eG) {}
    var acoes = []
    var papeis = []
    var ehDono = false
    var empGrant = []
    for (const g of meus) {
      const de = String(g.get('valid_from') || '')
      const ate = String(g.get('valid_until') || '')
      if (de !== '' && de.slice(0, 10) > hoje) continue
      if (ate !== '' && ate.slice(0, 10) < hoje) continue
      for (const a of lerLista(g.get('actions'))) if (acoes.indexOf(a) < 0) acoes.push(a)
      const r = String(g.get('role') || '')
      if (r !== '' && papeis.indexOf(r) < 0) papeis.push(r)
      if (lerLista(g.get('scope_accounts')).indexOf('*') >= 0) ehDono = true
      const eg = String(g.get('empresa') || '')
      if (eg !== '' && empGrant.indexOf(eg) < 0) empGrant.push(eg)
    }
    const gestao = papeis.indexOf('management') >= 0 || papeis.indexOf('gestao') >= 0
    const podeMarcar =
      gestao ||
      acoes.indexOf('reply_conversas') >= 0 ||
      acoes.indexOf('write_leads') >= 0 ||
      acoes.indexOf('manage_leads') >= 0 ||
      acoes.indexOf('manage_atendimento') >= 0
    const podeGerir =
      gestao || acoes.indexOf('manage_leads') >= 0 || acoes.indexOf('manage_atendimento') >= 0
    if (acoes.indexOf('read_conversas') < 0 || !podeMarcar) {
      return e.json(403, { ok: false, erro: 'sem permissão para mexer em etiquetas' })
    }
    var empresa = ''
    var pedida = ''
    try {
      pedida = String(e.request.header.get('X-Empresa') || '')
    } catch (eH) {}
    if (pedida !== '') {
      if (!ehDono && empGrant.indexOf(pedida) < 0) {
        return e.json(403, { ok: false, erro: 'sem acesso a esta empresa' })
      }
      empresa = pedida
    } else if (empGrant.length > 0) {
      empresa = empGrant[0]
    } else {
      try {
        const es = $app.findRecordsByFilter('empresas', 'ativa=true', '', 1, 0)
        if (es.length > 0) empresa = es[0].id
      } catch (eE) {}
    }
    if (empresa === '') return e.json(422, { ok: false, erro: 'empresa não identificada' })
    var email = ''
    try {
      email = String($app.findRecordById('users', e.auth.id).get('email') || '')
    } catch (eU) {}
    const ehFixture = email.toLowerCase().indexOf('fixture') >= 0
    const body = e.requestInfo().body || {}
    const acao = String(body.acao || 'criar')
    const empSql = empresa.replace(/'/g, '')

    if (acao === 'criar') {
      const nome = String(body.nome || '')
        .replace(/\s+/g, ' ')
        .trim()
      if (nome === '' || nome.length > 40) {
        return e.json(422, {
          ok: false,
          erro: 'entrada inválida',
          campos: { nome: 'escreva o nome da etiqueta (até 40 letras)' },
        })
      }
      const CORES = ['cinza', 'verde', 'amarelo', 'vermelho', 'azul', 'roxo']
      const cor = CORES.indexOf(String(body.cor || '')) >= 0 ? String(body.cor) : 'cinza'
      // chave sem acento e em minúsculas ("Orçamento" = "orcamento")
      const DE = 'áàâãäéèêëíìîïóòôõöúùûüçñ'
      const PARA = 'aaaaaeeeeiiiiooooouuuucn'
      var chave = ''
      for (const ch of nome.toLowerCase()) {
        const p = DE.indexOf(ch)
        chave += p >= 0 ? PARA.charAt(p) : ch
      }
      chave = chave.slice(0, 40)
      var ja = null
      try {
        const js = $app.findRecordsByFilter(
          'whatsapp_etiquetas',
          "empresa='" +
            empSql +
            "' && fixture=" +
            (ehFixture ? 'true' : 'false') +
            ' && nome_chave={:chave}',
          '',
          1,
          0,
          { chave: chave },
        )
        if (js.length > 0) ja = js[0]
      } catch (eJ) {}
      if (ja && ja.get('ativa') === true) {
        return e.json(200, {
          ok: true,
          id: ja.id,
          nome: String(ja.get('nome') || ''),
          cor: String(ja.get('cor') || 'cinza'),
          ja_existia: true,
        })
      }
      if (!ja) {
        var ativas = 0
        try {
          ativas = $app.findRecordsByFilter(
            'whatsapp_etiquetas',
            "empresa='" + empSql + "' && ativa=true && fixture=" + (ehFixture ? 'true' : 'false'),
            '',
            61,
            0,
          ).length
        } catch (eC) {}
        if (ativas >= 60) {
          return e.json(422, { ok: false, erro: 'limite de 60 etiquetas por empresa' })
        }
        ja = new Record($app.findCollectionByNameOrId('whatsapp_etiquetas'))
        ja.set('empresa', empresa)
        ja.set('nome_chave', chave)
        ja.set('fixture', ehFixture)
        ja.set('criado_por', e.auth.id)
      }
      ja.set('nome', nome)
      ja.set('cor', cor)
      ja.set('ativa', true)
      try {
        $app.save(ja)
      } catch (eS) {
        return e.json(500, { ok: false, erro: 'não consegui salvar a etiqueta' })
      }
      return e.json(201, { ok: true, id: ja.id, nome: nome, cor: cor, ja_existia: false })
    }

    if (acao === 'apagar') {
      if (!podeGerir) {
        return e.json(403, { ok: false, erro: 'só a gestão apaga etiquetas' })
      }
      var et = null
      try {
        et = $app.findRecordById('whatsapp_etiquetas', String(body.id || ''))
      } catch (eF) {}
      if (
        !et ||
        String(et.get('empresa') || '') !== empresa ||
        (et.get('fixture') === true) !== ehFixture
      ) {
        return e.json(404, { ok: false, erro: 'etiqueta não encontrada' })
      }
      et.set('ativa', false)
      try {
        $app.save(et)
      } catch (eS2) {
        return e.json(500, { ok: false, erro: 'não consegui apagar a etiqueta' })
      }
      return e.json(200, { ok: true, id: et.id, ativa: false })
    }

    return e.json(422, { ok: false, erro: 'ação inválida (use criar ou apagar)' })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/whatsapp/conversas/{id}/etiquetas',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    function lerLista(raw) {
      let out = []
      try {
        if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number') {
          out = JSON.parse(String.fromCharCode.apply(null, raw))
        } else if (typeof raw === 'string') {
          out = JSON.parse(raw)
        } else {
          out = raw || []
        }
      } catch (err) {}
      return Array.isArray(out) ? out : []
    }
    const hoje = new Date().toISOString().slice(0, 10)
    var meus = []
    try {
      meus = $app.findRecordsByFilter(
        'access_grants',
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )
    } catch (eG) {}
    var acoes = []
    var papeis = []
    var ehDono = false
    var temTudoLeads = false
    var empGrant = []
    for (const g of meus) {
      const de = String(g.get('valid_from') || '')
      const ate = String(g.get('valid_until') || '')
      if (de !== '' && de.slice(0, 10) > hoje) continue
      if (ate !== '' && ate.slice(0, 10) < hoje) continue
      const acts = lerLista(g.get('actions'))
      for (const a of acts) if (acoes.indexOf(a) < 0) acoes.push(a)
      const r = String(g.get('role') || '')
      if (r !== '' && papeis.indexOf(r) < 0) papeis.push(r)
      const sa = lerLista(g.get('scope_accounts'))
      if (sa.indexOf('*') >= 0) ehDono = true
      // mesma regra da lista de conversas: read_leads com escopo '*' vê tudo
      if (acts.indexOf('read_leads') >= 0 && sa.indexOf('*') >= 0) temTudoLeads = true
      const eg = String(g.get('empresa') || '')
      if (eg !== '' && empGrant.indexOf(eg) < 0) empGrant.push(eg)
    }
    const gestao = papeis.indexOf('management') >= 0 || papeis.indexOf('gestao') >= 0
    const podeMarcar =
      gestao ||
      acoes.indexOf('reply_conversas') >= 0 ||
      acoes.indexOf('write_leads') >= 0 ||
      acoes.indexOf('manage_leads') >= 0 ||
      acoes.indexOf('manage_atendimento') >= 0
    if (acoes.indexOf('read_conversas') < 0 || !podeMarcar) {
      return e.json(403, { ok: false, erro: 'sem permissão para marcar etiquetas' })
    }
    var empresa = ''
    var pedida = ''
    try {
      pedida = String(e.request.header.get('X-Empresa') || '')
    } catch (eH) {}
    if (pedida !== '') {
      if (!ehDono && empGrant.indexOf(pedida) < 0) {
        return e.json(403, { ok: false, erro: 'sem acesso a esta empresa' })
      }
      empresa = pedida
    } else if (empGrant.length > 0) {
      empresa = empGrant[0]
    } else {
      try {
        const es = $app.findRecordsByFilter('empresas', 'ativa=true', '', 1, 0)
        if (es.length > 0) empresa = es[0].id
      } catch (eE) {}
    }
    if (empresa === '') return e.json(422, { ok: false, erro: 'empresa não identificada' })
    var email = ''
    try {
      email = String($app.findRecordById('users', e.auth.id).get('email') || '')
    } catch (eU) {}
    const ehFixture = email.toLowerCase().indexOf('fixture') >= 0
    const body = e.requestInfo().body || {}
    const marcar = body.marcar !== false

    // ---------- a etiqueta: ativa, da empresa ativa, do mesmo mundo (teste × real) ----------
    var et = null
    try {
      et = $app.findRecordById('whatsapp_etiquetas', String(body.etiqueta || ''))
    } catch (eF) {}
    if (
      !et ||
      et.get('ativa') !== true ||
      String(et.get('empresa') || '') !== empresa ||
      (et.get('fixture') === true) !== ehFixture
    ) {
      return e.json(404, { ok: false, erro: 'etiqueta não encontrada' })
    }

    // ---------- as conversas da linha: a do caminho + as juntadas pelo telefone ----------
    const ids = [String(e.request.pathValue('id') || '')]
    const extras = Array.isArray(body.conversas) ? body.conversas : []
    for (const x of extras.slice(0, 20)) {
      const s = String(x || '')
      if (s !== '' && ids.indexOf(s) < 0) ids.push(s)
    }
    const conversas = []
    for (const cid of ids) {
      var c = null
      try {
        c = $app.findRecordById('whatsapp_conversas', cid)
      } catch (eC) {}
      if (!c) return e.json(404, { ok: false, erro: 'conversa não encontrada' })
      if ((c.get('fixture') === true) !== ehFixture) {
        return e.json(404, { ok: false, erro: 'conversa não encontrada' })
      }
      const empC = String(c.get('empresa') || '')
      if (empC !== empresa) return e.json(404, { ok: false, erro: 'conversa não encontrada' })

      // pode ver? (mesma regra da lista: whatsapp_conversas.js, 09/11)
      var pode = temTudoLeads
      const lid = String(c.get('lead') || '')
      var dono = ''
      if (lid !== '') {
        try {
          dono = String($app.findRecordById('crm_leads', lid).get('owner_id') || '')
        } catch (eL) {}
      }
      if (!pode) {
        try {
          const sin = $app.findRecordsByFilter(
            'whatsapp_sinais',
            "conversa='" + c.id + "'",
            '',
            1,
            0,
          )
          if (sin.length > 0 && lerLista(sin[0].get('leitores')).indexOf(e.auth.id) >= 0) {
            // `leitores` não fura a regra do dono
            if (dono === '' || dono === e.auth.id) pode = true
          }
        } catch (eS) {}
      }
      if (!pode && lid !== '' && dono === e.auth.id) pode = true
      if (!pode && lid === '') {
        try {
          const cx = $app.findRecordById('whatsapp_conexoes', String(c.get('conexao') || ''))
          if (
            String(cx.get('papel') || '') === 'vendedor' &&
            String(cx.get('vendedor_user') || '') === e.auth.id
          )
            pode = true
        } catch (eCx) {}
      }
      if (!pode) {
        return e.json(403, { ok: false, erro: 'sem permissão para esta conversa' })
      }
      conversas.push(c)
    }

    // ---------- marca ou tira ----------
    const colL = $app.findCollectionByNameOrId('whatsapp_conversa_etiquetas')
    for (const c of conversas) {
      var ja = []
      try {
        ja = $app.findRecordsByFilter(
          colL,
          "conversa='" + c.id + "' && etiqueta='" + et.id + "'",
          '',
          5,
          0,
        )
      } catch (eJ) {}
      try {
        if (marcar && ja.length === 0) {
          const r = new Record(colL)
          r.set('empresa', empresa)
          r.set('conversa', c.id)
          r.set('etiqueta', et.id)
          r.set('por', e.auth.id)
          r.set('fixture', ehFixture)
          $app.save(r)
        } else if (!marcar) {
          for (const r of ja) $app.delete(r)
        }
      } catch (eW) {
        return e.json(500, { ok: false, erro: 'não consegui salvar a etiqueta na conversa' })
      }
    }

    // devolve as etiquetas (ativas) da linha inteira
    const out = []
    for (const c of conversas) {
      try {
        const ls = $app.findRecordsByFilter(colL, "conversa='" + c.id + "'", '', 100, 0)
        for (const l of ls) {
          const eid = String(l.get('etiqueta') || '')
          if (eid !== '' && out.indexOf(eid) < 0) out.push(eid)
        }
      } catch (eO) {}
    }
    return e.json(200, { ok: true, etiquetas: out })
  },
  $apis.requireAuth(),
)
