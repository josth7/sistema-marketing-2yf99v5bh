/// <reference path="../pb_data/types.d.ts" />
/**
 * STATUS DO TEMPLATE NA META (26/11) — sem isso não há envio.
 *
 * O id da sessão da conexão central é `session_id` (não `connection_id`).
 * Aqui se consulta a lista de modelos aprovados direto na D-API, para saber
 * se o `haisan_apresentacao_vendedor` pode ser usado.
 *
 * GET /backend/v1/check/template-status
 */
routerAdd(
  'GET',
  '/backend/v1/check/template-status',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    const app = $app
    const out = { ok: true, modelos: [], alvo: null }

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
    } catch (e0) {}

    if (!central) {
      out.erro = 'sem conexao central'
      return e.json(200, out)
    }

    var chave = ''
    try {
      const nk = String(central.get('nome_segredo_chave') || '')
      if (nk !== '') chave = String($secrets.get(nk) || '')
      if (chave === '') chave = String($secrets.get('DAPI_USER_KEY') || '')
    } catch (e1) {}

    const sessao = String(central.get('session_id') || '')
    out.sessao = sessao.slice(0, 30)
    out.tem_chave = chave !== ''

    if (chave === '' || sessao === '') {
      out.erro = 'faltou chave ou sessao'
      return e.json(200, out)
    }

    try {
      const r = $http.send({
        url:
          'https://api.d-api.cloud/api/v1/connections/cloud-api/' +
          encodeURIComponent(sessao) +
          '/templates',
        method: 'GET',
        headers: { Authorization: chave, Accept: 'application/json' },
        timeout: 25,
      })
      var corpo = r.body
      if (Array.isArray(corpo)) corpo = String.fromCharCode.apply(null, corpo)
      out.http = Number(r.statusCode || 0)
      var lista = []
      try {
        const d = JSON.parse(String(corpo))
        lista = Array.isArray(d) ? d : d.data || d.templates || d.modelos || []
      } catch (eP) {
        out.corpo_inicio = String(corpo).slice(0, 240)
      }
      out.quantidade = lista.length
      for (const m of lista) {
        const nm = String(m.name || m.nome || '')
        const st = String(m.status || m.estado || '')
        const item = {
          nome: nm,
          status: st,
          categoria: String(m.category || m.categoria || ''),
          idioma: String(m.language || m.idioma || ''),
        }
        out.modelos.push(item)
        if (nm === 'haisan_apresentacao_vendedor') out.alvo = item
      }
      out.pode_enviar = out.alvo !== null && out.alvo.status.toUpperCase() === 'APPROVED'
    } catch (e2) {
      out.erro = String(e2).slice(0, 160)
    }

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
