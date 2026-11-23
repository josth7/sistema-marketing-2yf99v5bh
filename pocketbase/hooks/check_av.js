/// <reference path="../pb_data/types.d.ts" />
/**
 * POR QUE OS VENDEDORES NÃO RECEBEM ALERTA? (23/11)
 *
 * Levanta as três coisas que podem estar quebradas:
 *   1. o cron `wa_aviso_email` está ativo?
 *   2. o SMTP está configurado? (sem SMTP, `newMailClient().send` falha)
 *   3. os últimos eventos `aviso_email` — quantos saíram e quantos falharam?
 *   4. os vendedores têm e-mail cadastrado?
 *   5. o WhatsApp de aviso está ligado? (`ENVIAR_WHATSAPP` no código é false)
 *
 * Só leitura.
 *
 * GET /backend/v1/check/alertas-vendedor
 */
routerAdd(
  'GET',
  '/backend/v1/check/alertas-vendedor',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    const app = $app
    const out = { ok: true }

    // ---------- 1. crons de aviso ----------
    out.crons = []
    try {
      for (const c of app.findRecordsByFilter('_cron_settings', '', 'job', 200, 0)) {
        const j = String(c.get('job') || '')
        if (j.indexOf('aviso') >= 0)
          out.crons.push({ job: j, disabled: c.get('disabled') === true })
      }
    } catch (e0) {}

    // ---------- 2. SMTP ----------
    try {
      const s = app.settings()
      out.smtp = {
        habilitado: s.smtp.enabled === true,
        host: String(s.smtp.host || ''),
        porta: s.smtp.port,
        tem_usuario: String(s.smtp.username || '') !== '',
        tem_senha: String(s.smtp.password || '') !== '',
        remetente: String(s.meta.senderAddress || ''),
      }
    } catch (e1) {
      out.smtp = { erro: String(e1).slice(0, 140) }
    }

    // ---------- 3. eventos de aviso ----------
    var evs = []
    try {
      evs = app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_eventos'),
        "evento='aviso_email'",
        '-created',
        60,
        0,
      )
    } catch (e2) {}
    const porResultado = {}
    for (const v of evs) {
      const r = String(v.get('resultado') || '(vazio)')
      porResultado[r] = (porResultado[r] || 0) + 1
    }
    out.eventos_aviso_email = {
      total: evs.length,
      por_resultado: porResultado,
      ultimos: [],
    }
    for (var i = 0; i < Math.min(6, evs.length); i++) {
      out.eventos_aviso_email.ultimos.push({
        em: String(evs[i].get('created') || '').slice(0, 16),
        resultado: String(evs[i].get('resultado') || ''),
        email: String(evs[i].get('codigo_erro') || '').slice(0, 40),
      })
    }

    // ---------- 4. vendedores e e-mail ----------
    out.vendedores = []
    try {
      for (const c of app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_conexoes'),
        "papel='vendedor' && ativo=true && fixture=false",
        '',
        20,
        0,
      )) {
        const uid = String(c.get('vendedor_user') || '')
        var em = ''
        var nome = ''
        try {
          const u = app.findRecordById('users', uid)
          em = String(u.get('email') || '')
          nome = String(u.get('name') || '')
        } catch (eU) {}
        out.vendedores.push({
          nome: String(c.get('nome_exibicao') || nome || ''),
          email: em,
          tem_email: em !== '',
        })
      }
    } catch (e3) {}

    // ---------- 5. leads recentes sem aviso ----------
    out.leads_recentes = { total: 0, sem_aviso: 0 }
    try {
      const desde = '2026-11-16 00:00'
      const leads = app.findRecordsByFilter(
        app.findCollectionByNameOrId('crm_leads'),
        "fixture=false && created>='" + desde + "'",
        '-created',
        200,
        0,
      )
      out.leads_recentes.total = leads.length
      var sem = 0
      for (const l of leads) {
        var tem = 0
        try {
          tem = app.findRecordsByFilter(
            app.findCollectionByNameOrId('crm_lead_events'),
            "dedupe_key='aviso_lead_novo|" + l.id + "'",
            '',
            1,
            0,
          ).length
        } catch (eL) {}
        if (tem === 0) sem++
      }
      out.leads_recentes.sem_aviso = sem
    } catch (e4) {}

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
