/// <reference path="../pb_data/types.d.ts" />
/**
 * O QUE A D-API MANDA PARA DESCOBRIR A CAMPANHA? (24/11)
 *
 * O `anuncio_ref` está gravando a string "null": o campo que o código lê
 * (`data.external_ad_reply`) chega vazio. Preciso descobrir ONDE a D-API põe o
 * dado do anúncio.
 *
 * Aqui se procura, nas mensagens gravadas, QUALQUER rastro de referral: texto
 * bruto da mensagem, campos preenchidos, e a contagem por `evento_origem`.
 *
 * Só leitura.
 *
 * GET /backend/v1/check/formato-referral
 */
routerAdd(
  'GET',
  '/backend/v1/check/formato-referral',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    const app = $app
    const out = { ok: true, porEvento: {}, amostras: [] }

    // quantas mensagens de cada tipo de evento
    var msgs = []
    try {
      msgs = app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_mensagens'),
        "direcao='entrada'",
        '-created',
        300,
        0,
      )
    } catch (e0) {}

    for (const m of msgs) {
      const ev = String(m.get('evento_origem') || '(vazio)')
      out.porEvento[ev] = (out.porEvento[ev] || 0) + 1
    }

    // procura mensagem com texto que mencione anuncio/referral
    var achou = 0
    for (const m of msgs) {
      const ref = String(m.get('anuncio_ref') || '')
      const txt = String(m.get('texto') || '')
      if (ref !== '' && ref !== 'null') {
        out.amostras.push({ tipo: 'anuncio_ref', valor: ref.slice(0, 400) })
        achou++
      } else if (txt.indexOf('ad') >= 0 && txt.indexOf('referral') >= 0) {
        out.amostras.push({ tipo: 'texto', valor: txt.slice(0, 400) })
        achou++
      }
      if (out.amostras.length >= 6) break
    }

    // TODOS os campos da coleção de mensagens, para ver se falta algum
    out.campos = []
    try {
      const det = app.findCollectionByNameOrId('whatsapp_mensagens')
      for (const f of det.fields || []) out.campos.push(String(f.name))
    } catch (e1) {}

    // o campo anuncio_ref guarda o quê, na prática?
    var comNull = 0
    var comValor = 0
    for (const m of msgs) {
      const r = String(m.get('anuncio_ref') || '')
      if (r === 'null') comNull++
      else if (r !== '') comValor++
    }
    out.anuncio_ref = { com_texto_null: comNull, com_valor_real: comValor }

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
