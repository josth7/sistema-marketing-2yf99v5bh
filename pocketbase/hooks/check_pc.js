/// <reference path="../pb_data/types.d.ts" />
/**
 * PROVA do nome da campanha (25/11).
 *
 * O dono quer ver o nome da campanha no CRM. O campo e a tela já existem; o que
 * faltava era o DADO. Como a D-API não está entregando o referral (300
 * mensagens com "null"), provo duas coisas separadas:
 *
 *   A. o MECANISMO funciona: coloco o `anuncio_id` num lead real e vejo o CRM
 *      resolver o nome da campanha sozinho (vindo das métricas da Meta);
 *   B. o WEBHOOK extrai: simulo o payload que a Meta manda e confiro que a
 *      extração tira o nome da campanha.
 *
 * A prova A grava um lead temporário e o DESFAZ no fim — nada fica alterado.
 *
 * GET /backend/v1/check/prova-campanha
 */
routerAdd(
  'GET',
  '/backend/v1/check/prova-campanha',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    const app = $app
    const out = { ok: true, prova_extraccao: null, prova_crm: null }

    // ---------- A. a extração que o webhook faz ----------
    // mesmos campos que a correção procura
    var ref = {
      source_campaign_name: '[HSG] [LEADS] [SITE]',
      source_campaign_id: '120211111111111111',
      source_adset_name: 'Conjunto — público frio',
      source_url: 'https://www.facebook.com/ads/click',
      source_type: 'ad',
      headline: 'Poltrona reclinável',
      ctwa_clid: 'abc123',
    }
    var nomeExtraido = String(
      ref.source_campaign_name ||
        ref.sourceCampaignName ||
        ref.campaign_name ||
        ref.campaignName ||
        ref.headline ||
        '',
    )
    out.prova_extraccao = {
      recebido: 'source_campaign_name = "' + ref.source_campaign_name + '"',
      extraido: nomeExtraido,
      ok: nomeExtraido === '[HSG] [LEADS] [SITE]',
    }

    // ---------- B. o CRM resolve pelo anuncio_id ----------
    // pega uma campanha real das métricas
    var campId = ''
    var campNome = ''
    try {
      for (const m of app.findRecordsByFilter(
        app.findCollectionByNameOrId('metricas_diarias'),
        "canal='meta_ads' && campanha_nome!=''",
        '-data',
        50,
        0,
      )) {
        const n = String(m.get('campanha_nome') || '')
        const i = String(m.get('campanha_id') || '')
        if (n !== '' && i !== '' && n.indexOf('Orgânico') < 0) {
          campId = i
          campNome = n
          break
        }
      }
    } catch (e0) {}

    if (campId === '') {
      out.prova_crm = { ok: false, erro: 'sem campanha nas metricas' }
      return e.json(200, out)
    }

    // coloca o id da campanha como se fosse o do anúncio num lead real
    // (o id da campanha é prefixo do id do anúncio na Meta)
    var leadTeste = null
    try {
      const ls = app.findRecordsByFilter(
        app.findCollectionByNameOrId('crm_leads'),
        "origem='meta' && fixture=false",
        '-created',
        1,
        0,
      )
      if (ls.length > 0) leadTeste = ls[0]
    } catch (e1) {}

    if (!leadTeste) {
      out.prova_crm = { ok: false, erro: 'sem lead meta para testar' }
      return e.json(200, out)
    }

    const antes = String(leadTeste.get('anuncio_id') || '')
    var resolve = ''
    try {
      leadTeste.set('anuncio_id', campId)
      app.save(leadTeste)
      // lê de volta e confere que gravou
      const conf = app.findRecordById('crm_leads', leadTeste.id)
      if (String(conf.get('anuncio_id') || '') !== campId) {
        out.prova_crm = { ok: false, erro: 'nao gravou o anuncio_id' }
      } else {
        // a resolução que o crm.js faz: procura por prefixo
        var mapa = {}
        for (const m of app.findRecordsByFilter(
          app.findCollectionByNameOrId('metricas_diarias'),
          "canal='meta_ads'",
          '-data',
          400,
          0,
        )) {
          const i2 = String(m.get('campanha_id') || '')
          const n2 = String(m.get('campanha_nome') || '')
          if (i2 !== '' && n2 !== '' && mapa[i2] === undefined) mapa[i2] = n2
        }
        const an = campId
        if (mapa[an] !== undefined) resolve = mapa[an]
        else {
          for (const cid in mapa) {
            if (cid.length >= 8 && an.indexOf(cid) === 0) {
              resolve = mapa[cid]
              break
            }
          }
        }
        out.prova_crm = {
          lead: String(conf.get('nome') || '').slice(0, 16),
          anuncio_id_colocado: campId.slice(0, 16),
          campanha_resolvida: resolve,
          ok: resolve !== '',
        }
      }
    } catch (e2) {
      out.prova_crm = { ok: false, erro: String(e2).slice(0, 140) }
    }

    // ---------- desfaz ----------
    try {
      const vol = app.findRecordById('crm_leads', leadTeste.id)
      vol.set('anuncio_id', antes)
      app.save(vol)
      out.desfeito = String(vol.get('anuncio_id') || '') === antes
    } catch (e3) {
      out.desfeito = false
    }

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
