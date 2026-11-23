/// <reference path="../pb_data/types.d.ts" />
/**
 * PROVA do envio de e-mail ao vendedor (23/11).
 *
 * O cron está registrado, mas registrar não é provar: preciso ver o e-mail
 * SAIR pelo SMTP. Esta rota dispara a MESMA mensagem do `wa_aviso_email` para
 * um endereço informado e devolve o resultado real (sucesso ou o erro do SMTP).
 *
 * GET /backend/v1/check/prova-email?para=email@x
 */
routerAdd(
  'GET',
  '/backend/v1/check/prova-email',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    var destino = String(e.request.url.query().get('para') || '')
    if (destino === '') return e.json(400, { ok: false, erro: 'informe ?para=' })

    const out = { ok: false, para: destino, etapas: [] }

    // 1. SMTP configurado?
    try {
      const s = $app.settings()
      out.smtp = {
        habilitado: s.smtp.enabled === true,
        host: String(s.smtp.host || ''),
        porta: s.smtp.port,
        remetente: String(s.meta.senderAddress || ''),
      }
      out.etapas.push({ passo: 'ler configuracao SMTP', ok: s.smtp.enabled === true })
    } catch (e1) {
      out.etapas.push({ passo: 'SMTP', ok: false, erro: String(e1).slice(0, 140) })
      return e.json(200, out)
    }

    // 2. envia de verdade
    try {
      const msg = new MailerMessage({
        from: {
          address: $app.settings().meta.senderAddress || 'nao-responda@haisan.com.br',
          name: $app.settings().meta.senderName || 'Haisan',
        },
        to: [{ address: destino }],
        subject: 'Haisan — teste de alerta de lead novo',
        text:
          'Este é um teste do alerta que o vendedor recebe quando entra um lead novo.\n\n' +
          'Se você recebeu, o canal de e-mail está funcionando.\n\n' +
          'Sistema Marketing · https://sistema-marketing-1f51e.goskip.app',
      })
      $app.newMailClient().send(msg)
      out.etapas.push({ passo: 'enviar pelo SMTP', ok: true })
      out.ok = true
    } catch (e2) {
      out.etapas.push({ passo: 'enviar pelo SMTP', ok: false, erro: String(e2).slice(0, 200) })
    }

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
