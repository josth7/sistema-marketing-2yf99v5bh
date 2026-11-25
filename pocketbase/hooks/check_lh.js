/// <reference path="../pb_data/types.d.ts" />
/**
 * LEADS DE HOJE — chegaram ao vendedor? (25/11)
 *
 * O dono diz: "no celular dos vendedores não estão chegando os leads".
 *
 * Aqui se vê, para os leads de hoje:
 *   · quantos entraram, quantos têm dono, quantos ficaram sem dono;
 *   · se o aviso por e-mail saiu;
 *   · se o aviso por WhatsApp saiu (hoje está DESLIGADO no código);
 *   · quantas conversas estão em triagem (o robô ainda perguntando).
 *
 * Só leitura.
 *
 * GET /backend/v1/check/leads-hoje-celular
 */
routerAdd(
  'GET',
  '/backend/v1/check/leads-hoje-celular',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    const app = $app
    const out = { ok: true, leads: [], resumo: {} }

    var leads = []
    try {
      leads = app.findRecordsByFilter(
        app.findCollectionByNameOrId('crm_leads'),
        "fixture=false && created>='2026-11-25 00:00'",
        '-created',
        200,
        0,
      )
    } catch (e0) {
      out.erro = String(e0).slice(0, 140)
      return e.json(200, out)
    }

    const nomes = {}
    try {
      for (const u of app.findRecordsByFilter('users', '', '', 300, 0)) {
        nomes[u.id] = String(u.get('name') || u.get('email') || '')
      }
    } catch (e1) {}

    const colEv = app.findCollectionByNameOrId('crm_lead_events')
    var comDono = 0
    var semDono = 0
    var comAviso = 0

    for (const l of leads) {
      const dono = String(l.get('owner_id') || '')
      if (dono === '') semDono++
      else comDono++

      var aviso = 0
      try {
        aviso = app.findRecordsByFilter(
          colEv,
          "dedupe_key='aviso_lead_novo|" + l.id + "'",
          '',
          1,
          0,
        ).length
      } catch (e2) {}
      if (aviso > 0) comAviso++

      // estado da conversa deste lead
      var estadoConv = ''
      try {
        const cvs = app.findRecordsByFilter(
          app.findCollectionByNameOrId('whatsapp_conversas'),
          "lead='" + l.id + "'",
          '',
          1,
          0,
        )
        if (cvs.length > 0) estadoConv = String(cvs[0].get('estado') || '')
      } catch (e3) {}

      if (out.leads.length < 40) {
        out.leads.push({
          hora: String(l.get('created') || '').slice(11, 16),
          nome: String(l.get('nome') || '').slice(0, 20),
          dono: dono === '' ? '(SEM DONO)' : nomes[dono] || '(?)',
          etapa: String(l.get('status') || ''),
          conversa: estadoConv,
          avisado: aviso > 0,
        })
      }
    }

    // conversas em triagem hoje (o robô ainda está perguntando)
    var emTriagem = 0
    try {
      emTriagem = app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_conversas'),
        "estado='triagem' && fixture=false",
        '',
        200,
        0,
      ).length
    } catch (e4) {}

    out.resumo = {
      leads_hoje: leads.length,
      com_dono: comDono,
      sem_dono: semDono,
      com_aviso_registrado: comAviso,
      conversas_em_triagem: emTriagem,
    }
    return e.json(200, out)
  },
  $apis.requireAuth(),
)
