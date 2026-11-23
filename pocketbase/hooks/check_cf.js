/// <reference path="../pb_data/types.d.ts" />
routerAdd(
  'GET',
  '/backend/v1/check/conferencia',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })
    const app = $app
    const out = { ok: true }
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
    out.leads_na_janela = leads.length
    var avisos = 0
    try {
      avisos = app.findRecordsByFilter(
        app.findCollectionByNameOrId('crm_lead_events'),
        "dedupe_key~'aviso_lead_novo|'",
        '',
        3000,
        0,
      ).length
    } catch (e1) {}
    out.eventos_aviso_total = avisos
    // dos leads da janela, quantos tem aviso
    const colEv = app.findCollectionByNameOrId('crm_lead_events')
    var com = 0,
      sem = 0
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
      } catch (e2) {}
      if (ja > 0) com++
      else sem++
    }
    out.com_aviso = com
    out.sem_aviso = sem
    out.todos = leads.length
    return e.json(200, out)
  },
  $apis.requireAuth(),
)
