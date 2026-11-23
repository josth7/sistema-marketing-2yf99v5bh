/// <reference path="../pb_data/types.d.ts" />
routerAdd(
  'GET',
  '/backend/v1/check/eventos-recentes',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })
    const app = $app
    const out = { ok: true, total: 0, amostra: [], campos: [] }
    try {
      const det = app.findCollectionByNameOrId('crm_lead_events')
      out.campos = (det.fields || []).map(function (f) {
        return f.name
      })
    } catch (e0) {}
    var evs = []
    try {
      evs = app.findRecordsByFilter(
        app.findCollectionByNameOrId('crm_lead_events'),
        '',
        '-created',
        20,
        0,
      )
    } catch (e1) {
      out.erro = String(e1).slice(0, 120)
    }
    out.total = evs.length
    for (const ev of evs) {
      out.amostra.push({
        criado: String(ev.get('created') || '').slice(0, 16),
        tipo: String(ev.get('tipo') || ''),
        dk: String(ev.get('dedupe_key') || '').slice(0, 40),
        texto: String(ev.get('texto') || '').slice(0, 50),
      })
    }
    return e.json(200, out)
  },
  $apis.requireAuth(),
)
