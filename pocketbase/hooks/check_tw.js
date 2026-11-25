/// <reference path="../pb_data/types.d.ts" />
/**
 * AS TRAVAS DO AVISO POR WHATSAPP (25/11) — fecho do diagnóstico.
 *
 * Falta confirmar duas coisas antes de dizer ao dono por que não roda:
 *   · `admin_config.aviso_vendedor_ativo` — a autorização da Administração;
 *   · o MODELO `haisan_apresentacao_vendedor` está aprovado na Meta?
 *   · dos 9 "NÃO enviado" de hoje, de quem eram (para saber se o Douglas,
 *     que está com apresentação ligada, também falhou).
 *
 * GET /backend/v1/check/travas-whatsapp
 */
routerAdd(
  'GET',
  '/backend/v1/check/travas-whatsapp',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    const app = $app
    const out = { ok: true }

    // ---------- 1. autorização da Administração ----------
    var cfg = null
    try {
      for (const v of app.findRecordsByFilter('admin_config', '', '', 200, 0)) {
        if (!cfg || Number(v.get('versao') || 0) > Number(cfg.get('versao') || 0)) cfg = v
      }
    } catch (e0) {}
    if (cfg) {
      out.gestao = {
        versao: Number(cfg.get('versao') || 0),
        aviso_vendedor_ativo: cfg.get('aviso_vendedor_ativo') !== false,
        valor_bruto: String(cfg.get('aviso_vendedor_ativo')),
        preco_marketing: Number(cfg.get('preco_marketing') || 0),
        preco_utilidade: Number(cfg.get('preco_utilidade') || 0),
      }
    }

    // ---------- 2. os "NÃO enviado" de hoje, por dono ----------
    var evs = []
    try {
      evs = app.findRecordsByFilter(
        app.findCollectionByNameOrId('crm_lead_events'),
        "tipo='nota' && texto~'apresentação desligada' && created>='2026-11-25 00:00'",
        '-created',
        100,
        0,
      )
    } catch (e1) {}

    const nomes = {}
    try {
      for (const u of app.findRecordsByFilter('users', '', '', 300, 0)) {
        nomes[u.id] = String(u.get('name') || '')
      }
    } catch (e2) {}

    out.bloqueados_hoje = evs.length
    out.por_vendedor = {}
    for (const v of evs) {
      const lid = String(v.get('lead_id') || '')
      var dono = ''
      try {
        const l = app.findRecordById('crm_leads', lid)
        dono = String(l.get('owner_id') || '')
      } catch (eL) {}
      const quem = dono === '' ? '(sem dono)' : nomes[dono] || '(?)'
      out.por_vendedor[quem] = (out.por_vendedor[quem] || 0) + 1
    }

    // ---------- 3. o modelo está aprovado na Meta? ----------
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
    } catch (e3) {}

    out.modelo = { nome: 'haisan_apresentacao_vendedor', status: '(nao consultado)' }
    if (central) {
      var chave = ''
      try {
        const nomeChave = String(central.get('nome_segredo_chave') || '')
        if (nomeChave !== '') chave = String($secrets.get(nomeChave) || '')
        if (chave === '') chave = String($secrets.get('DAPI_USER_KEY') || '')
      } catch (e4) {}
      const sessao = String(central.get('connection_id') || '')
      if (chave !== '' && sessao !== '') {
        try {
          const r = $http.send({
            url:
              'https://api.d-api.cloud/api/v1/connections/cloud-api/' +
              encodeURIComponent(sessao) +
              '/templates',
            method: 'GET',
            headers: { Authorization: chave, Accept: 'application/json' },
            timeout: 20,
          })
          var corpo = r.body
          if (Array.isArray(corpo)) corpo = String.fromCharCode.apply(null, corpo)
          if (Number(r.statusCode || 0) >= 200 && Number(r.statusCode || 0) < 300) {
            var lista = []
            try {
              const d = JSON.parse(String(corpo))
              lista = Array.isArray(d) ? d : d.data || d.templates || []
            } catch (eP) {}
            out.modelos_encontrados = []
            for (const m of lista) {
              const nm = String(m.name || m.nome || '')
              if (nm !== '')
                out.modelos_encontrados.push({
                  nome: nm,
                  status: String(m.status || m.estado || ''),
                })
              if (nm === 'haisan_apresentacao_vendedor')
                out.modelo = { nome: nm, status: String(m.status || m.estado || '') }
            }
          } else {
            out.modelo.erro_http = Number(r.statusCode || 0)
          }
        } catch (e5) {
          out.modelo.erro = String(e5).slice(0, 120)
        }
      }
    }

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
