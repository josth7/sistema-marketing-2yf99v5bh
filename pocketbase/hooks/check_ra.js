/// <reference path="../pb_data/types.d.ts" />
/**
 * Roda o envio de aviso AGORA (23/11), fora do horário do cron, para provar.
 * Mesma lógica do hook: lê a config da Administração, pega os leads do
 * destinatário e envia. Só faz o que o cron faria.
 *
 * GET /backend/v1/check/roda-aviso
 */
routerAdd(
  'GET',
  '/backend/v1/check/roda-aviso',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })
    const app = $app
    const out = { ok: true, destinatarios: 0, enviados: 0, falhas: [], porVendedor: [] }

    var cfg = null
    try {
      for (const v of app.findRecordsByFilter('admin_config', '', '', 200, 0))
        if (!cfg || Number(v.get('versao') || 0) > Number(cfg.get('versao') || 0)) cfg = v
    } catch (e0) {}
    if (!cfg) {
      out.erro = 'sem admin_config'
      return e.json(200, out)
    }
    if (cfg.get('email_ativo') !== true) {
      out.erro = 'email_ativo=false'
      return e.json(200, out)
    }

    var ids = []
    try {
      const r = cfg.get('email_destinatarios')
      ids =
        Array.isArray(r) && r.length > 0 && typeof r[0] === 'number'
          ? JSON.parse(String.fromCharCode.apply(null, r))
          : typeof r === 'string'
            ? JSON.parse(r)
            : r || []
    } catch (e1) {}
    if (!Array.isArray(ids) || !ids.length) {
      out.erro = 'sem destinatarios'
      return e.json(200, out)
    }
    out.destinatarios = ids.length

    const colEv = app.findCollectionByNameOrId('crm_lead_events')
    const colTr = app.findCollectionByNameOrId('whatsapp_eventos')

    for (const uid of ids) {
      var u = null
      try {
        u = app.findRecordById('users', String(uid))
      } catch (e2) {
        continue
      }
      const email = String(u.get('email') || '')
      if (email === '') continue
      const nome = String(u.get('name') || '')

      // leads do destinatário que ainda não foram avisados
      var meus = []
      try {
        meus = app.findRecordsByFilter(
          app.findCollectionByNameOrId('crm_leads'),
          "owner_id='" + u.id + "' && fixture=false",
          '-created',
          30,
          0,
        )
      } catch (e3) {}
      var lista = []
      for (const l of meus) {
        var ja = 0
        try {
          ja = app.findRecordsByFilter(
            colEv,
            "dedupe_key='aviso_email|" + email + '|' + l.id + "'",
            '',
            1,
            0,
          ).length
        } catch (e4) {}
        if (ja === 0) lista.push(l)
        if (lista.length >= 12) break
      }
      if (!lista.length) {
        out.porVendedor.push({ nome: nome, email: email, novos: 0 })
        continue
      }

      var corpo = 'Você tem ' + lista.length + ' lead(s) novo(s) na Haisan:\n\n'
      for (const l of lista) {
        corpo +=
          '• ' +
          String(l.get('nome') || '(sem nome)') +
          ' — ' +
          String(l.get('telefone') || '') +
          ' — etapa ' +
          String(l.get('status') || '') +
          '\n'
      }
      corpo += '\nAbra o sistema: https://sistema-marketing-1f51e.goskip.app\n'
      corpo += '\n(Aviso automatico.)\n'

      var enviado = false,
        erro = ''
      try {
        const msg = new MailerMessage({
          from: {
            address: $app.settings().meta.senderAddress || 'nao-responda@haisan.com.br',
            name: $app.settings().meta.senderName || 'Haisan',
          },
          to: [{ address: email }],
          subject: 'Haisan — ' + lista.length + ' lead(s) novo(s) para voce',
          text: corpo,
        })
        $app.newMailClient().send(msg)
        enviado = true
      } catch (eM) {
        erro = String(eM).slice(0, 140)
        out.falhas.push({ email: email, erro: erro })
      }

      if (enviado) {
        out.enviados++
        for (const l of lista) {
          try {
            const ev = new Record(colEv)
            ev.set('dedupe_key', 'aviso_email|' + email + '|' + l.id)
            ev.set('lead_id', l.id)
            ev.set('tipo', 'nota')
            ev.set('texto', 'Aviso por email enviado para ' + email)
            ev.set('user_id', '')
            $app.save(ev)
          } catch (eEv) {}
        }
      }
      out.porVendedor.push({ nome: nome, email: email, novos: lista.length, enviado: enviado })
    }
    return e.json(200, out)
  },
  $apis.requireAuth(),
)
