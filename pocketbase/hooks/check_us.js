/// <reference path="../pb_data/types.d.ts" />
routerAdd(
  'GET',
  '/backend/v1/check/ultimo-sem',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })
    const app = $app
    var leads = []
    try {
      leads = app.findRecordsByFilter(
        app.findCollectionByNameOrId('crm_leads'),
        "fixture=false && created>='2026-11-20 00:00'",
        '-created',
        1000,
        0,
      )
    } catch (e0) {}
    const colEv = app.findCollectionByNameOrId('crm_lead_events')
    for (const l of leads) {
      var ja = 0
      try {
        ja = app.findRecordsByFilter(
          colEv,
          "dedupe_key='aviso_lead_novo|" + l.id + "'",
          '',
          1,
          0,
        ).length
      } catch (e1) {}
      if (ja > 0) continue
      var evs = []
      try {
        for (const ev of app.findRecordsByFilter(colEv, "lead_id='" + l.id + "'", '', 5, 0))
          evs.push(String(ev.get('tipo') || '') + ':' + String(ev.get('texto') || '').slice(0, 40))
      } catch (e2) {}
      return e.json(200, {
        ok: true,
        quando: String(l.get('created') || '').slice(0, 16),
        nome: String(l.get('nome') || '').slice(0, 20),
        dono: String(l.get('owner_id') || '').slice(0, 10) || '(SEM DONO)',
        etapa: String(l.get('status') || ''),
        eventos: evs,
      })
    }
    return e.json(200, { ok: true, nada: true })
  },
  $apis.requireAuth(),
)
