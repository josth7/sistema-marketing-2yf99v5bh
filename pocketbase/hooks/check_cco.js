/// <reference path="../pb_data/types.d.ts" />
routerAdd(
  'GET',
  '/backend/v1/check/conf-conn',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })
    const out = { ok: true, conexoes: [] }
    for (const c of $app.findRecordsByFilter(
      app.findCollectionByNameOrId('whatsapp_conexoes'),
      "papel='central' && ativo=true",
      '',
      5,
      0,
    )) {
      var api = ''
      try {
        api = String(c.get('api') || c.get('tipo') || c.get('provedor') || '')
      } catch (e1) {}
      out.conexoes.push({
        nome: String(c.get('nome_exibicao') || ''),
        numero: String(c.get('numero') || '').slice(-4),
        connection_id: String(c.get('connection_id') || '').slice(0, 20),
        display: String(c.get('display_phone_number') || '').slice(-4),
        verified: String(c.get('verified_name') || ''),
        cloud: c.get('connectionId') !== undefined || c.get('wabaId') !== undefined,
        campos_api: api,
      })
    }
    // campos da colecao para saber o que existe
    try {
      const det = $app.findCollectionByNameOrId('whatsapp_conexoes')
      out.campos = (det.fields || []).map(function (f) {
        return f.name
      })
    } catch (e2) {}
    return e.json(200, out)
  },
  $apis.requireAuth(),
)
