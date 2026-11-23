/// <reference path="../pb_data/types.d.ts" />
routerAdd(
  'GET',
  '/backend/v1/check/porque-sem-aviso',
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
        500,
        0,
      )
    } catch (e0) {}
    const colEv = app.findCollectionByNameOrId('crm_lead_events')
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
      if (tem > 0 || em > 0) continue
      // por que? procura o pedido de transferencia e o evento de falha
      var pedidos = 0,
        falhas = 0,
        eventos = []
      try {
        for (const t of app.findRecordsByFilter(
          app.findCollectionByNameOrId('whatsapp_transferencias'),
          "lead='" + l.id + "'",
          '-created',
          5,
          0,
        ))
          pedidos++
      } catch (e3) {}
      try {
        falhas = app.findRecordsByFilter(
          app.findCollectionByNameOrId('whatsapp_eventos'),
          "evento='aviso_lead_novo_falha' && ref_id='" + l.id + "'",
          '',
          10,
          0,
        ).length
      } catch (e4) {}
      // eventos do lead na trilha
      try {
        for (const ev of app.findRecordsByFilter(colEv, "lead_id='" + l.id + "'", '', 7, 0))
          eventos.push(
            String(ev.get('tipo') || '') + ':' + String(ev.get('texto') || '').slice(0, 40),
          )
      } catch (e5) {}
      out.itens.push({
        quando: String(l.get('created') || '').slice(0, 16),
        nome: String(l.get('nome') || '').slice(0, 20),
        dono: String(l.get('owner_id') || '').slice(0, 8) || '(vazio)',
        pedidos_transferencia: pedidos,
        eventos_falha: falhas,
        eventos: eventos.slice(0, 3),
      })
    }
    out.total = out.itens.length
    return e.json(200, out)
  },
  $apis.requireAuth(),
)
