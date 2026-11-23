/// <reference path="../pb_data/types.d.ts" />
/** Contagem leve: leads da janela e quantos tem aviso. Sem loop caro. */
routerAdd(
  'GET',
  '/backend/v1/check/leads-conta',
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
        300,
        0,
      )
    } catch (e0) {
      out.erro = String(e0).slice(0, 120)
      return e.json(200, out)
    }
    out.total = leads.length
    // uma UNICA consulta de eventos da janela, indexada por texto
    const chaves = {}
    try {
      const evs = app.findRecordsByFilter(
        app.findCollectionByNameOrId('crm_lead_events'),
        "tipo='status' && created>='2026-11-20 00:00'",
        '',
        2000,
        0,
      )
      for (const ev of evs) {
        const k = String(ev.get('dedupe_key') || '')
        if (k.indexOf('aviso_lead_novo|') === 0) chaves[k.replace('aviso_lead_novo|', '')] = 1
        const lid = String(ev.get('lead_id') || '')
        const txt = String(ev.get('texto') || '')
        if (lid !== '' && txt.indexOf('Aviso por email') >= 0) chaves['EM:' + lid] = 1
      }
    } catch (e1) {
      out.erro_ev = String(e1).slice(0, 120)
    }
    var sem = []
    for (const l of leads) {
      if (chaves[l.id] === 1 || chaves['EM:' + l.id] === 1) continue
      sem.push({
        quando: String(l.get('created') || '').slice(0, 16),
        nome: String(l.get('nome') || '').slice(0, 20),
        dono: String(l.get('owner_id') || '').slice(0, 8) !== '' ? 'tem' : '(SEM DONO)',
      })
    }
    out.sem_aviso = sem.length
    out.com_aviso = leads.length - sem.length
    out.sem_dono = 0
    for (const x of sem) if (x.dono === '(SEM DONO)') out.sem_dono++
    out.lista = sem.slice(0, 20)
    return e.json(200, out)
  },
  $apis.requireAuth(),
)
