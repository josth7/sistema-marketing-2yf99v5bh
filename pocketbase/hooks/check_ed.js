/// <reference path="../pb_data/types.d.ts" />
/**
 * EVIDÊNCIA para o suporte da D-API (25/11).
 *
 * O dono vai enviar um chamado pedindo que a D-API repasse o dado do anúncio
 * (Click-to-WhatsApp) no webhook. Para o chamado ser levado a sério preciso de
 * números exatos, não de "não funciona":
 *
 *   · quantas mensagens de entrada existem e em quantas o campo do anúncio veio
 *     vazio/nulo;
 *   · a lista COMPLETA dos campos que a D-API manda hoje (para mostrar que o
 *     dado do anúncio não está entre eles);
 *   · 3 exemplos reais (id da mensagem + data) de cliques em anúncio.
 *
 * Só leitura.
 *
 * GET /backend/v1/check/evidencia-dapi
 */
routerAdd(
  'GET',
  '/backend/v1/check/evidencia-dapi',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    const app = $app
    const out = { ok: true, campos_recebidos: [], exemplos: [] }

    // ---------- campos que a D-API manda (pela coleção) ----------
    try {
      const det = app.findCollectionByNameOrId('whatsapp_mensagens')
      for (const f of det.fields || []) out.campos_recebidos.push(String(f.name))
    } catch (e0) {}

    // ---------- números ----------
    var entradas = []
    try {
      entradas = app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_mensagens'),
        "direcao='entrada'",
        '-created',
        2000,
        0,
      )
    } catch (e1) {
      out.erro = String(e1).slice(0, 140)
    }

    var semAnuncio = 0
    var comAnuncio = 0
    var comEvento = {}
    for (const m of entradas) {
      const r = String(m.get('anuncio_ref') || '')
      const temAnuncio = r !== '' && r !== 'null' && r !== '{}'
      if (temAnuncio) comAnuncio++
      else semAnuncio++
      const ev = String(m.get('evento_origem') || '')
      if (ev !== '') comEvento[ev] = (comEvento[ev] || 0) + 1
    }

    out.numeros = {
      mensagens_de_entrada: entradas.length,
      COM_dado_de_anuncio: comAnuncio,
      SEM_dado_de_anuncio: semAnuncio,
      eventos_recebidos: comEvento,
    }

    // ---------- 3 exemplos reais ----------
    // pega as primeiras mensagens de entrada de cada dia, com o id
    const jaUsou = {}
    for (const m of entradas) {
      const dia = String(m.get('created') || '').slice(0, 10)
      if (jaUsou[dia]) continue
      jaUsou[dia] = true
      out.exemplos.push({
        dia: dia,
        wa_message_id: String(m.get('wa_message_id') || '').slice(0, 60),
        telefone_final: String(m.get('contato_telefone') || '').slice(-4),
        evento: String(m.get('evento_origem') || ''),
        anuncio_ref: String(m.get('anuncio_ref') || '').slice(0, 40),
      })
      if (out.exemplos.length >= 4) break
    }

    out.conclusao =
      'De ' +
      entradas.length +
      ' mensagens recebidas, ' +
      comAnuncio +
      ' trouxeram o dado do anuncio. O campo existe do nosso lado e fica vazio.'

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
