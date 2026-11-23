/// <reference path="../pb_data/types.d.ts" />
/**
 * TODOS os leads novos de sexta até hoje foram notificados? (23/11)
 *
 * Sexta = 20/11/2026 (hoje é segunda, 23/11). A janela cobre 20/11 00:00 até
 * agora.
 *
 * Para CADA lead novo mostra:
 *   · quando entrou, dono, etapa;
 *   · se teve aviso de distribuição (`aviso_lead_novo|<lead>`);
 *   · se teve aviso por e-mail (`aviso_email|<email>|<lead>`);
 *   · se ficou SEM aviso nenhum.
 *
 * Só leitura.
 *
 * GET /backend/v1/check/leads-sexta
 */
routerAdd(
  'GET',
  '/backend/v1/check/leads-sexta',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    const app = $app
    const out = {
      ok: true,
      janela: '2026-11-20 00:00 ate agora',
      leads: [],
      resumo: {},
      sem_aviso_lista: [],
    }

    // ---------- leads da janela ----------
    var leads = []
    try {
      leads = app.findRecordsByFilter(
        app.findCollectionByNameOrId('crm_leads'),
        "fixture=false && created>='2026-11-20 00:00'",
        '-created',
        500,
        0,
      )
    } catch (e0) {
      out.erro = String(e0).slice(0, 140)
      return e.json(200, out)
    }

    // ---------- nomes ----------
    const nomes = {}
    try {
      for (const u of app.findRecordsByFilter('users', '', '', 300, 0)) {
        nomes[u.id] = String(u.get('name') || u.get('email') || '')
      }
    } catch (e1) {}

    const colEv = app.findCollectionByNameOrId('crm_lead_events')
    const colWa = app.findCollectionByNameOrId('whatsapp_eventos')

    var comAviso = 0
    var semAviso = 0
    var semDono = 0

    for (const l of leads) {
      const dono = String(l.get('owner_id') || '')
      const donoNome = dono === '' ? '(SEM DONO)' : nomes[dono] || '(?)'

      // 1. aviso de distribuição
      var temDist = 0
      try {
        temDist = app.findRecordsByFilter(
          colEv,
          "dedupe_key='aviso_lead_novo|" + l.id + "'",
          '',
          1,
          0,
        ).length
      } catch (e2) {}

      // 2. aviso por e-mail (procura por qualquer e-mail deste lead)
      var temEmail = 0
      try {
        temEmail = app.findRecordsByFilter(
          colEv,
          "lead_id='" + l.id + "' && tipo='nota'",
          '',
          3,
          0,
        ).length
      } catch (e3) {}

      // 3. evento de aviso no whatsapp_eventos (o que o cron grava)
      var temWa = 0
      try {
        temWa = app.findRecordsByFilter(
          colWa,
          "evento='aviso_email' && ref_id='" + l.id + "'",
          '',
          1,
          0,
        ).length
      } catch (e4) {}

      const avisado = temDist > 0 || temEmail > 0 || temWa > 0
      if (avisado) comAviso++
      else semAviso++
      if (dono === '') semDono++

      const item = {
        quando: String(l.get('created') || '').slice(0, 16),
        nome: String(l.get('nome') || '').slice(0, 24),
        tel: String(l.get('telefone') || '').slice(-6),
        dono: donoNome,
        etapa: String(l.get('status') || ''),
        aviso_distribuicao: temDist > 0,
        aviso_email: temEmail > 0 || temWa > 0,
        avisado: avisado,
      }

      if (out.leads.length < 80) out.leads.push(item)
      if (!avisado && out.sem_aviso_lista.length < 40) {
        out.sem_aviso_lista.push({
          quando: item.quando,
          nome: item.nome,
          tel: item.tel,
          dono: item.dono,
          etapa: item.etapa,
        })
      }
    }

    out.resumo = {
      total_novos: leads.length,
      com_aviso: comAviso,
      sem_aviso: semAviso,
      sem_dono: semDono,
      todos_avisados: leads.length > 0 && semAviso === 0,
    }
    return e.json(200, out)
  },
  $apis.requireAuth(),
)
