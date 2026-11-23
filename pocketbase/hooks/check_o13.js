/// <reference path="../pb_data/types.d.ts" />
/** Verifica SO os leads sem aviso: por que escaparam. Consultas poucas. */
routerAdd(
  'GET',
  '/backend/v1/check/os13',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })
    const app = $app
    const out = { ok: true, itens: [] }
    var leads = []
    try {
      leads = app.findRecordsByFilter(
        app.findCollectionByNameOrId('crm_leads'),
        "fixture=false && created>='2026-11-20 00:00'",
        '-created',
        300,
        0,
      )
    } catch (e0) {}
    const colEv = app.findCollectionByNameOrId('crm_lead_events')
    const colTr = app.findCollectionByNameOrId('whatsapp_transferencias')
    const colWa = app.findCollectionByNameOrId('whatsapp_eventos')
    var n = 0
    for (const l of leads) {
      var tem = 0
      try {
        tem = app.findRecordsByFilter(
          colEv,
          "dedupe_key='aviso_lead_novo|" + l.id + "'",
          '',
          1,
          0,
        ).length
      } catch (e1) {}
      if (tem > 0) continue
      var em = 0
      try {
        em = app.findRecordsByFilter(
          colEv,
          "lead_id='" + l.id + "' && tipo='nota'",
          '',
          3,
          0,
        ).length
      } catch (e2) {}
      if (em > 0) continue
      n++
      if (n > 15) continue
      var ped = 0,
        fal = 0,
        est = ''
      try {
        const ts = app.findRecordsByFilter(colTr, "lead='" + l.id + "'", '-created', 3, 0)
        ped = ts.length
        if (ts.length) est = String(ts[0].get('estado') || '')
      } catch (e3) {}
      try {
        fal = app.findRecordsByFilter(
          colWa,
          "evento='aviso_lead_novo_falha' && ref_id='" + l.id + "'",
          '',
          5,
          0,
        ).length
      } catch (e4) {}
      out.itens.push({
        quando: String(l.get('created') || '').slice(0, 16),
        nome: String(l.get('nome') || '').slice(0, 18),
        dono: String(l.get('owner_id') || '') === '' ? '(SEM DONO)' : 'tem',
        pedidos: ped,
        estado_transferencia: est,
        falhas: fal,
      })
    }
    out.sem_aviso = n
    return e.json(200, out)
  },
  $apis.requireAuth(),
)
