/// <reference path="../pb_data/types.d.ts" />
/**
 * JANELA REAL (26/11) — correção da medição.
 *
 * ERRO QUE EU IA COMETER: medi "janela aberta" olhando as mensagens de ENTRADA
 * na conexão DO VENDEDOR. Isso é sempre recente — porque são os CLIENTES
 * escrevendo para ele. Deu "0h" para os 4 e eu ia mandar o alerta achando que
 * passaria; a Meta recusaria do mesmo jeito (é o que aconteceu nos 236 envios).
 *
 * A JANELA CERTA (regra da Meta) é: o VENDEDOR mandou mensagem PARA O NOSSO
 * NÚMERO nas últimas 24h. Ou seja: na conexão CENTRAL, direção 'entrada',
 * contato = número do vendedor.
 *
 * GET /backend/v1/check/janela-certa
 */
routerAdd(
  'GET',
  '/backend/v1/check/janela-certa',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    const app = $app
    const out = { ok: true, vendedores: [] }
    const agora = Date.now()

    // conexão central
    var central = null
    try {
      const cs = app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_conexoes'),
        "papel='central' && ativo=true",
        '',
        1,
        0,
      )
      if (cs.length > 0) central = cs[0]
    } catch (e0) {}

    if (!central) {
      out.erro = 'sem conexao central'
      return e.json(200, out)
    }
    out.central = String(central.get('nome_exibicao') || '')

    var conexoes = []
    try {
      conexoes = app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_conexoes'),
        "papel='vendedor' && ativo=true && fixture=false",
        '',
        20,
        0,
      )
    } catch (e1) {}

    const colM = app.findCollectionByNameOrId('whatsapp_mensagens')

    for (const c of conexoes) {
      const numero = String(c.get('numero') || '').replace(/\D/g, '')
      const fim = numero.slice(-8)
      const item = {
        vendedor: String(c.get('nome_exibicao') || ''),
        numero_final: numero.slice(-4),
        janela_aberta: false,
        ultima_msg_dele_na_central_h: null,
      }

      if (fim.length === 8) {
        // procura mensagens na CENTRAL cujo contato seja o número do vendedor
        var msgs = []
        try {
          msgs = app.findRecordsByFilter(
            colM,
            "conexao='" + central.id + "' && direcao='entrada'",
            '-enviada_em',
            300,
            0,
          )
        } catch (e2) {}

        for (const m of msgs) {
          const tel = String(m.get('contato_telefone') || '').replace(/\D/g, '')
          if (tel.indexOf(fim) < 0) continue
          // é mensagem DESTE vendedor para a central
          const q = String(m.get('enviada_em') || '')
          if (q === '') continue
          const t = new Date(q.replace(' ', 'T')).getTime()
          if (t > 0) {
            const h = Math.round((agora - t) / 3600000)
            item.ultima_msg_dele_na_central_h = h
            item.janela_aberta = h < 24
          }
          break
        }
      }

      out.vendedores.push(item)
    }

    out.resumo = {
      com_janela: out.vendedores.filter(function (v) {
        return v.janela_aberta
      }).length,
      total: out.vendedores.length,
    }
    out.aviso =
      'Janela so existe se o VENDEDOR mandou mensagem ao numero da central nas ultimas 24h. Sem template aprovado, nada sai fora disso.'

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
