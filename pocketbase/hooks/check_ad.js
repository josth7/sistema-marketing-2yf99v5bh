/// <reference path="../pb_data/types.d.ts" />
/** Envia o aviso aos leads da janela que têm dono válido e não foram avisados. */
routerAdd(
  'GET',
  '/backend/v1/check/avisa-donos',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })
    const app = $app
    const desde = String(e.request.url.query().get('desde') || '2026-11-20')
    const out = { ok: true, desde: desde, porVendedor: [], sem_aviso: 0, erros: [] }
    const emailDe = {},
      nomeDe = {}
    try {
      for (const c of app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_conexoes'),
        "papel='vendedor' && ativo=true && fixture=false",
        '',
        20,
        0,
      )) {
        const uid = String(c.get('vendedor_user') || '')
        if (uid === '') continue
        try {
          const u = app.findRecordById('users', uid)
          emailDe[uid] = String(u.get('email') || '')
          nomeDe[uid] = String(c.get('nome_exibicao') || '')
        } catch (e1) {}
      }
    } catch (e2) {}
    var leads = []
    try {
      leads = app.findRecordsByFilter(
        app.findCollectionByNameOrId('crm_leads'),
        "fixture=false && created>='" + desde + " 00:00'",
        '-created',
        400,
        0,
      )
    } catch (e3) {}
    const colEv = app.findCollectionByNameOrId('crm_lead_events')
    const por = {}
    for (const l of leads) {
      const ow = String(l.get('owner_id') || '')
      if (ow === '' || emailDe[ow] === undefined) continue
      var ja = 0
      try {
        ja = app.findRecordsByFilter(
          colEv,
          "dedupe_key='aviso_lead_novo|" + l.id + "'",
          '',
          1,
          0,
        ).length
      } catch (e4) {}
      if (ja > 0) continue
      if (!por[ow]) por[ow] = []
      por[ow].push(l)
    }
    for (const uid in por) {
      const lista = por[uid],
        email = emailDe[uid]
      out.sem_aviso += lista.length
      var corpo = 'Você tem ' + lista.length + ' lead(s) que ainda não tinham sido avisados:\n\n'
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
      corpo +=
        '\nAbra o sistema: https://sistema-marketing-1f51e.goskip.app\n\n(Aviso automatico.)\n'
      var enviado = false
      try {
        const msg = new MailerMessage({
          from: {
            address: $app.settings().meta.senderAddress || 'nao-responda@haisan.com.br',
            name: $app.settings().meta.senderName || 'Haisan',
          },
          to: [{ address: email }],
          subject: 'Haisan — ' + lista.length + ' lead(s) esperando voce',
          text: corpo,
        })
        $app.newMailClient().send(msg)
        enviado = true
      } catch (eM) {
        out.erros.push({ email: email, erro: String(eM).slice(0, 120) })
      }
      for (const l of lista) {
        try {
          const ev = new Record(colEv)
          ev.set('dedupe_key', 'aviso_lead_novo|' + l.id)
          ev.set('lead_id', l.id)
          ev.set('tipo', 'status')
          ev.set(
            'texto',
            'Lead avisado para ' +
              (nomeDe[uid] || email) +
              (enviado ? ' por email' : ' (email falhou, fica na tela)'),
          )
          ev.set('user_id', '')
          $app.save(ev)
        } catch (eEv) {}
      }
      out.porVendedor.push({
        vendedor: nomeDe[uid] || email,
        email: email,
        leads: lista.length,
        email_enviado: enviado,
      })
    }
    return e.json(200, out)
  },
  $apis.requireAuth(),
)
