/// <reference path="../pb_data/types.d.ts" />
/**
 * Campanha de origem pela UTM (SPEC-4-005; pedido do consultor em 30/11 para
 * a gestão saber de qual campanha do Google veio cada lead).
 *
 * Quem clica num anúncio do Google (ou num link do site) e cai no WhatsApp
 * chega sem o "referral" da Meta: o único rastro da campanha é a UTM que o
 * botão de WhatsApp do site/anúncio coloca na mensagem pronta, por exemplo
 * "Olá! https://haisan.com.br/?utm_source=google&utm_medium=cpc&utm_campaign=moveis-sob-medida".
 *
 * Este cron lê as mensagens de ENTRADA com `utm_` ou `gclid=` no texto e
 * guarda no lead, SEM campo novo (a SPEC tira campos de UTM do lead):
 *   - `origem`  ← utm_source (google → google; meta/facebook/instagram → meta;
 *                 instagram + utm_medium orgânico → organico; site → site);
 *                 só troca origem vazia ou "whatsapp" (nunca troca a do anúncio
 *                 da Meta, carteira, manual ou importação);
 *   - `campanha` ← utm_campaign, só se o lead ainda não tem campanha;
 *   - `anuncio_id` ← utm_content (id do anúncio, padrão da tela), só se vazio;
 *   - `tags_origem` ← "utm:fonte/meio/campanha/conteúdo/termo" (+ gclid), que
 *                 também marca o lead como já lido (não relê).
 * Grava um evento "nota" na trilha do lead. Teste e real não se misturam.
 * Janela: 48 h a cada execução; na primeira execução depois de carregar o
 * hook, 120 dias (pega quem já chegou com UTM). Roda nos minutos 3, 13, 23…
 * para não coincidir com o cron da IA do lead (que também grava o lead).
 * Rollback: apagar este arquivo (o lead fica como está; nada mais é lido).
 */
cronAdd('crm_utm_campanha', '3,13,23,33,43,53 * * * *', () => {
  try {
    function dec(v) {
      try {
        return decodeURIComponent(String(v).replace(/\+/g, ' '))
      } catch (eD) {
        return String(v)
      }
    }
    function ler(txt, chave) {
      const m = new RegExp('[?&#\\s;,(]' + chave + '=([^&#\\s;,)]+)', 'i').exec(' ' + txt)
      return m ? dec(m[1]).trim() : ''
    }
    var janelaH = 48
    try {
      const st = $app.store()
      if (!st.has('crm_utm_campanha_backfill')) {
        janelaH = 24 * 120
        st.set('crm_utm_campanha_backfill', true)
      }
    } catch (eSt) {}
    const desde = new Date(Date.now() - janelaH * 3600000)
      .toISOString()
      .replace('T', ' ')
      .slice(0, 19)
    var msgs = []
    try {
      msgs = $app.findRecordsByFilter(
        'whatsapp_mensagens',
        "direcao='entrada' && lead!='' && created>='" +
          desde +
          "' && (texto~'utm_' || texto~'gclid=')",
        '',
        3000,
        0,
      )
    } catch (eM) {
      console.log('crm_utm_campanha: leitura falhou -> ' + String(eM).slice(0, 160))
      return
    }
    var comUtm = 0
    var atualizados = 0
    const vistos = {}
    for (const m of msgs) {
      const leadId = String(m.get('lead') || '')
      if (leadId === '' || vistos[leadId]) continue
      const txt = String(m.get('texto') || '')
      const src = ler(txt, 'utm_source').toLowerCase()
      const med = ler(txt, 'utm_medium').toLowerCase()
      const camp = ler(txt, 'utm_campaign').slice(0, 200)
      const cont = ler(txt, 'utm_content').slice(0, 120)
      const term = ler(txt, 'utm_term').slice(0, 80)
      const gclid = ler(txt, 'gclid').slice(0, 200)
      if (src === '' && camp === '' && gclid === '') continue
      comUtm++
      vistos[leadId] = true
      var lead = null
      try {
        lead = $app.findRecordById('crm_leads', leadId)
      } catch (eL) {}
      if (!lead) continue
      // teste e real nunca se misturam
      if ((lead.get('fixture') === true) !== (m.get('fixture') === true)) continue
      const tags = String(lead.get('tags_origem') || '')
      if (tags.indexOf('utm:') >= 0) continue // já lido

      var origemUtm = ''
      if (/^(google|google_ads|google-ads|googleads|adwords|gads)$/.test(src)) origemUtm = 'google'
      else if (src === '' && gclid !== '') origemUtm = 'google'
      else if (/^(meta|facebook|fb|instagram|ig|meta_ads|facebook_ads|instagram_ads)$/.test(src)) {
        origemUtm =
          /^(instagram|ig)$/.test(src) && /^(organic|organico|orgânico|bio|perfil)$/.test(med)
            ? 'organico'
            : 'meta'
      } else if (/^(site|website|haisan)$/.test(src)) origemUtm = 'site'
      else if (src === 'whatsapp') origemUtm = 'whatsapp'

      const origemAtual = String(lead.get('origem') || '')
      const trocaOrigem =
        origemUtm !== '' &&
        origemUtm !== origemAtual &&
        (origemAtual === '' || origemAtual === 'whatsapp')
      // campanha só quando a UTM não contradiz a origem que o lead já tem
      const combina =
        origemUtm === '' || trocaOrigem || origemUtm === origemAtual || origemAtual === 'carteira'
      const gravaCampanha = combina && camp !== '' && String(lead.get('campanha') || '') === ''
      const gravaAnuncio =
        combina &&
        cont !== '' &&
        String(lead.get('anuncio_id') || '') === '' &&
        (origemUtm === 'google' || origemUtm === 'meta')

      if (trocaOrigem) lead.set('origem', origemUtm)
      if (gravaCampanha) lead.set('campanha', camp)
      if (gravaAnuncio) lead.set('anuncio_id', cont)
      const marca =
        'utm:' + [src, med, camp, cont, term].join('/') + (gclid !== '' ? ' gclid:' + gclid : '')
      lead.set('tags_origem', ((tags !== '' ? tags + '; ' : '') + marca).slice(0, 500))
      try {
        $app.save(lead)
        atualizados++
      } catch (eS) {
        console.log(
          'crm_utm_campanha: lead ' + leadId + ' nao salvou -> ' + String(eS).slice(0, 140),
        )
        continue
      }
      try {
        const ROT = {
          google: 'Google',
          meta: 'Meta',
          organico: 'Instagram orgânico',
          site: 'site',
          whatsapp: 'WhatsApp',
        }
        const ev = new Record($app.findCollectionByNameOrId('crm_lead_events'))
        ev.set('lead_id', leadId)
        ev.set('tipo', 'nota')
        ev.set(
          'texto',
          'Origem lida da UTM da mensagem do cliente: ' +
            (ROT[origemUtm] || src || 'fonte não informada') +
            (camp !== '' ? ' · campanha ' + camp : '') +
            (trocaOrigem || gravaCampanha
              ? ''
              : ' (o lead já tinha origem/campanha; nada trocado)'),
        )
        ev.set('fixture', lead.get('fixture') === true)
        $app.save(ev)
      } catch (eEv) {}
    }
    console.log(
      'crm_utm_campanha: ' +
        msgs.length +
        ' mensagem(ns) lida(s), ' +
        comUtm +
        ' lead(s) com UTM, ' +
        atualizados +
        ' atualizado(s) (janela ' +
        janelaH +
        ' h)',
    )
  } catch (e) {
    console.log('crm_utm_campanha: falhou -> ' + String(e).slice(0, 160))
  }
})
