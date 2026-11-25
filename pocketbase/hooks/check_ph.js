/// <reference path="../pb_data/types.d.ts" />
/**
 * POR QUE O AVISO DE HOJE NÃO SAIU (25/11)
 *
 * 15 leads hoje, 14 com dono, e ZERO com aviso registrado. Já corrigi:
 *   · o cron wa_aviso_email (registrado em _cron_settings)
 *   · os 4 vendedores na lista de destinatários
 *   · a dedupe_key em crm_lead_events
 *   · o cron pula lead com dono (corrigido em 23/11)
 *
 * Então algo ainda bloqueia. Aqui se vê, com o estado real:
 *   · o cron está registrado e ativo?
 *   · a lista de destinatários tem os vendedores?
 *   · os eventos aviso_email de hoje — houve tentativa?
 *   · os eventos aviso_lead_novo de hoje
 *   · o que o cron lê: admin_config, ligado, e-mail ativo
 *
 * GET /backend/v1/check/porque-hoje
 */
routerAdd(
  'GET',
  '/backend/v1/check/porque-hoje',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    const app = $app
    const out = { ok: true }

    // 1. crons
    out.crons = []
    try {
      for (const c of app.findRecordsByFilter('_cron_settings', '', 'job', 200, 0)) {
        const j = String(c.get('job') || '')
        if (j.indexOf('aviso') >= 0)
          out.crons.push({ job: j, disabled: c.get('disabled') === true })
      }
    } catch (e0) {}

    // 2. admin_config atual
    var cfg = null
    try {
      for (const v of app.findRecordsByFilter('admin_config', '', '', 200, 0)) {
        if (!cfg || Number(v.get('versao') || 0) > Number(cfg.get('versao') || 0)) cfg = v
      }
    } catch (e1) {}
    if (cfg) {
      var ids = []
      try {
        const r = cfg.get('email_destinatarios')
        ids =
          Array.isArray(r) && r.length > 0 && typeof r[0] === 'number'
            ? JSON.parse(String.fromCharCode.apply(null, r))
            : typeof r === 'string'
              ? JSON.parse(r)
              : r || []
      } catch (e2) {}
      out.admin = {
        versao: Number(cfg.get('versao') || 0),
        email_ativo: cfg.get('email_ativo') === true,
        destinatarios: Array.isArray(ids) ? ids.length : 0,
      }
    }

    // 3. eventos de aviso de hoje
    var evEmail = []
    var evLead = []
    try {
      evEmail = app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_eventos'),
        "evento='aviso_email' && created>='2026-11-25 00:00'",
        '-created',
        20,
        0,
      )
    } catch (e3) {}
    try {
      evLead = app.findRecordsByFilter(
        app.findCollectionByNameOrId('crm_lead_events'),
        "dedupe_key~'aviso_lead_novo|' && created>='2026-11-25 00:00'",
        '-created',
        20,
        0,
      )
    } catch (e4) {}

    out.eventos_email_hoje = evEmail.length
    out.eventos_lead_hoje = evLead.length
    out.amostra_email = []
    for (const v of evEmail.slice(0, 5)) {
      out.amostra_email.push({
        hora: String(v.get('created') || '').slice(11, 16),
        resultado: String(v.get('resultado') || ''),
        quem: String(v.get('codigo_erro') || '').slice(0, 30),
      })
    }

    // 4. conversas transferidas: quem deveria ver?
    var transf = 0
    try {
      transf = app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_conversas'),
        "estado='transferida' && fixture=false",
        '',
        200,
        0,
      ).length
    } catch (e5) {}
    out.conversas_transferidas = transf

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
