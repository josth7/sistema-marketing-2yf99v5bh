/// <reference path="../pb_data/types.d.ts" />
/**
 * O DADO DA CAMPANHA CHEGA NO WEBHOOK E SE PERDE ONDE? (24/11)
 *
 * Descoberta: 0 de 2496 leads têm `anuncio_id` e `campanha`. Então a atribuição
 * de anúncio NUNCA foi gravada. Duas hipóteses:
 *   (a) a D-API não manda `referral` (então não há como saber a campanha);
 *   (b) manda, mas o webhook perde antes de gravar.
 *
 * Aqui se procura a prova: mensagens com `anuncio_ref` preenchido, mensagens
 * com `evento_origem` e o texto do `referral` recebido.
 *
 * Só leitura.
 *
 * GET /backend/v1/check/referral-chega
 */
routerAdd(
  'GET',
  '/backend/v1/check/referral-chega',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    const app = $app
    const out = { ok: true }

    // ---------- 1. mensagens com anuncio_ref ----------
    var comRef = []
    try {
      comRef = app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_mensagens'),
        "anuncio_ref!=''",
        '-created',
        10,
        0,
      )
    } catch (e0) {
      out.erro = String(e0).slice(0, 140)
    }
    out.mensagens_com_anuncio_ref = comRef.length
    out.exemplos_ref = []
    for (const m of comRef) {
      out.exemplos_ref.push({
        em: String(m.get('created') || '').slice(0, 16),
        ref: String(m.get('anuncio_ref') || '').slice(0, 300),
      })
    }

    // ---------- 2. conversas com anuncio_id ----------
    var convCom = 0
    try {
      convCom = app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_conversas'),
        "anuncio_id!=''",
        '',
        20,
        0,
      ).length
    } catch (e1) {}
    out.conversas_com_anuncio = convCom

    // ---------- 3. total de mensagens de entrada (para comparar) ----------
    try {
      out.mensagens_entrada = app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_mensagens'),
        "direcao='entrada'",
        '',
        2000,
        0,
      ).length
    } catch (e2) {}

    // ---------- 4. a coleção tem os campos? ----------
    out.campos_lead = []
    try {
      const det = app.findCollectionByNameOrId('crm_leads')
      for (const f of det.fields || []) {
        const n = String(f.name)
        if (n.indexOf('anuncio') >= 0 || n.indexOf('campanha') >= 0 || n.indexOf('ctwa') >= 0)
          out.campos_lead.push(n)
      }
    } catch (e3) {}

    out.campos_mensagem = []
    try {
      const det2 = app.findCollectionByNameOrId('whatsapp_mensagens')
      for (const f of det2.fields || []) {
        const n = String(f.name)
        if (n.indexOf('anuncio') >= 0) out.campos_mensagem.push(n)
      }
    } catch (e4) {}

    out.conclusao =
      comRef.length > 0
        ? 'O referral CHEGA e fica gravado na mensagem: o nome da campanha pode ser resolvido depois.'
        : 'Nenhuma mensagem tem anuncio_ref: o referral NAO esta chegando (ou nao foi gravado).'

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
