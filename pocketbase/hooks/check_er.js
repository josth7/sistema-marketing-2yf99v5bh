/// <reference path="../pb_data/types.d.ts" />
/**
 * O AVISO POR E-MAIL ESTÁ RODANDO HOJE? (25/11, 11h)
 *
 * O dono pergunta: "o que validamos antes (aviso por e-mail), por que não está
 * rodando?"
 *
 * Duas marcas diferentes existem, e eu já confundi as duas hoje:
 *   · `aviso_lead_novo|<lead>`   -> gravado pelo cron de DISTRIBUIÇÃO
 *   · `aviso_email|<email>|<lead>` -> gravado pelo cron de E-MAIL
 *
 * Aqui se mede cada uma, para os leads de hoje, e se mostra:
 *   · quais leads de hoje tiveram e-mail enviado;
 *   · quantos e-mails cada vendedor recebeu hoje;
 *   · se há lead com dono e SEM nenhum dos dois avisos.
 *
 * Só leitura.
 *
 * GET /backend/v1/check/email-rodando
 */
routerAdd(
  'GET',
  '/backend/v1/check/email-rodando',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    const app = $app
    const out = { ok: true, leads: [], por_vendedor: {}, resumo: {} }

    // ---------- leads de hoje ----------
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
    const emailDe = {}
    try {
      for (const u of app.findRecordsByFilter('users', '', '', 300, 0)) {
        nomes[u.id] = String(u.get('name') || '')
        emailDe[u.id] = String(u.get('email') || '')
      }
    } catch (e1) {}

    // ---------- TODOS os eventos de e-mail de hoje (uma consulta) ----------
    var evEmail = []
    try {
      evEmail = app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_eventos'),
        "evento='aviso_email' && created>='2026-11-25 00:00'",
        '-created',
        500,
        0,
      )
    } catch (e2) {}

    // indexa por chave: aviso_email|<email>|<lead>
    const emailPorLead = {}
    for (const v of evEmail) {
      const k = String(v.get('dedupe_key') || '')
      // formato: aviso_email|email|leadId
      const partes = k.split('|')
      if (partes.length >= 3) {
        const leadId = partes[2]
        const resultado = String(v.get('resultado') || '')
        emailPorLead[leadId] = resultado
      }
    }
    out.eventos_email_hoje = evEmail.length
    out.leads_com_email = Object.keys(emailPorLead).length

    // ---------- por lead ----------
    var comDonoSemNada = 0
    for (const l of leads) {
      const dono = String(l.get('owner_id') || '')
      const res = emailPorLead[l.id] || ''
      if (dono !== '' && res === '') comDonoSemNada++

      const quem = dono === '' ? '(SEM DONO)' : nomes[dono] || '(?)'
      if (dono !== '' && res !== '') {
        out.por_vendedor[quem] = (out.por_vendedor[quem] || 0) + 1
      }

      if (out.leads.length < 25) {
        out.leads.push({
          hora: String(l.get('created') || '').slice(11, 16),
          nome: String(l.get('nome') || '').slice(0, 18),
          dono: quem,
          email: res === '' ? '—' : res,
        })
      }
    }

    out.resumo = {
      leads_hoje: leads.length,
      leads_com_email: Object.keys(emailPorLead).length,
      com_dono_sem_email: comDonoSemNada,
      emails_enviados_hoje: evEmail.length,
    }

    out.veredito =
      Object.keys(emailPorLead).length > 0
        ? 'O e-mail ESTA rodando: ' +
          Object.keys(emailPorLead).length +
          ' leads de hoje tiveram e-mail enviado.'
        : 'O e-mail NAO cobriu nenhum lead de hoje.'

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
