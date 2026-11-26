/// <reference path="../pb_data/types.d.ts" />
/**
 * ENVIA O ALERTA AOS VENDEDORES (26/11, pedido do dono).
 *
 * O dono: "verifique se tem leads parados e envie alerta nos celulares dos
 * vendedores".
 *
 * ANTES DE ENVIAR, o que já está medido:
 *   · 186 leads parados em 7 dias (Fábio 39, Adriana 46, Douglas 59, Elisangela 42);
 *   · o template `haisan_apresentacao_vendedor` NÃO existe na Meta — só o
 *     `campanha_black_2026` (MARKETING) está aprovado;
 *   · logo, fora da janela de 24h não há como enviar.
 *
 * Então: para cada vendedor, confiro se a janela está ABERTA (ele mandou
 * mensagem para o número nas últimas 24h). Só envio para quem tem janela.
 * Quem não tem, recebe o motivo na resposta — nada de tentar e falhar em
 * silêncio.
 *
 * GET /backend/v1/check/alerta-parados?enviar=1
 */
routerAdd(
  'GET',
  '/backend/v1/check/alerta-parados',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    const app = $app
    const enviar = String(e.request.url.query().get('enviar') || '') === '1'
    const out = { ok: true, enviar: enviar, vendedores: [] }

    const colConv = app.findCollectionByNameOrId('whatsapp_conversas')
    const colM = app.findCollectionByNameOrId('whatsapp_mensagens')
    const colEnv = app.findCollectionByNameOrId('whatsapp_envios')

    // ---------- conta os parados de cada vendedor ----------
    var leads = []
    try {
      leads = app.findRecordsByFilter(
        app.findCollectionByNameOrId('crm_leads'),
        "fixture=false && created>='2026-11-19 00:00'",
        '-created',
        1000,
        0,
      )
    } catch (e0) {}

    const ultima = {}
    try {
      for (const m of app.findRecordsByFilter(
        colM,
        "fixture=false && enviada_em>='2026-11-19 00:00'",
        '-enviada_em',
        3000,
        0,
      )) {
        const lid = String(m.get('lead') || '')
        if (lid !== '' && ultima[lid] === undefined) {
          ultima[lid] = {
            direcao: String(m.get('direcao') || ''),
            quando: String(m.get('enviada_em') || ''),
          }
        }
      }
    } catch (e1) {}

    const agora = Date.now()
    const contagem = {} // owner_id -> {qtd, mais_antigo_h}
    for (const l of leads) {
      const etapa = String(l.get('status') || '')
      if (etapa === 'finalizado' || etapa === 'descartado') continue
      const dono = String(l.get('owner_id') || '')
      if (dono === '') continue
      const u = ultima[l.id]
      var horas = 0
      if (u) {
        const t = new Date(String(u.quando).replace(' ', 'T')).getTime()
        if (t > 0) horas = Math.round((agora - t) / 3600000)
      } else {
        const t2 = new Date(String(l.get('created') || '').replace(' ', 'T')).getTime()
        if (t2 > 0) horas = Math.round((agora - t2) / 3600000)
      }
      const clientePorUltimo = u ? u.direcao === 'entrada' : true
      if (clientePorUltimo && horas >= 4) {
        if (!contagem[dono]) contagem[dono] = { qtd: 0, mais_antigo_h: 0 }
        contagem[dono].qtd++
        if (horas > contagem[dono].mais_antigo_h) contagem[dono].mais_antigo_h = horas
      }
    }

    // ---------- uma conexão + um modelo de texto por vendedor ----------
    var conexoes = []
    try {
      conexoes = app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_conexoes'),
        "papel='vendedor' && ativo=true && fixture=false",
        '',
        20,
        0,
      )
    } catch (e2) {}

    for (const c of conexoes) {
      const uid = String(c.get('vendedor_user') || '')
      const numero = String(c.get('numero') || '')
      const dados = contagem[uid] || { qtd: 0, mais_antigo_h: 0 }

      // ---------- a janela está aberta? ----------
      // A janela é: houve mensagem de ENTRADA do número do vendedor para esta
      // conexão nas últimas 24 horas.
      var janelaAberta = false
      var ultimaEntradaH = null
      try {
        const msgs = app.findRecordsByFilter(
          colM,
          "conexao='" + c.id + "' && direcao='entrada'",
          '-enviada_em',
          50,
          0,
        )
        for (const m of msgs) {
          const q = String(m.get('enviada_em') || '')
          if (q === '') continue
          const t = new Date(q.replace(' ', 'T')).getTime()
          if (t > 0) {
            const h = (agora - t) / 3600000
            ultimaEntradaH = Math.round(h)
            janelaAberta = h < 24
            break
          }
        }
      } catch (e3) {}

      const item = {
        vendedor: String(c.get('nome_exibicao') || ''),
        numero: numero.slice(-4),
        parados: dados.qtd,
        mais_antigo_h: dados.mais_antigo_h,
        janela_aberta: janelaAberta,
        ultima_msg_vendedor_h: ultimaEntradaH,
        enviado: false,
      }

      // ---------- o texto ----------
      if (dados.qtd > 0) {
        item.texto =
          '🔔 ' +
          String(c.get('nome_exibicao') || '') +
          ', você tem ' +
          dados.qtd +
          ' cliente(s) esperando resposta' +
          (dados.mais_antigo_h > 0 ? ' — o mais antigo há ' + dados.mais_antigo_h + 'h' : '') +
          '.\n\nAbra Conversas: https://sistema-marketing-1f51e.goskip.app/conversas'
      }

      // ---------- envia, se pedido e possível ----------
      if (enviar && dados.qtd > 0 && janelaAberta && numero !== '') {
        try {
          const env = new Record(colEnv)
          env.set('conexao', String(c.id))
          env.set('destino_telefone', numero)
          env.set('motivo', 'alerta_parados')
          env.set('modo', 'texto')
          env.set('texto', item.texto)
          env.set('estado', 'pendente')
          env.set('tentativas', 0)
          env.set('fixture', false)
          env.set(
            'dedupe_key',
            'alerta_parados|' + uid + '|' + new Date().toISOString().slice(0, 13),
          )
          app.save(env)
          item.enfileirado_id = env.id.slice(0, 8)
          item.enviado = true
        } catch (e4) {
          item.erro_envio = String(e4).slice(0, 140)
        }
      } else if (enviar && dados.qtd > 0 && !janelaAberta) {
        item.motivo_nao_enviado =
          'janela de 24h FECHADA (ultima mensagem do vendedor: ' +
          (ultimaEntradaH === null ? 'nenhuma' : ultimaEntradaH + 'h atras') +
          ') e nao existe template aprovado'
      }

      out.vendedores.push(item)
    }

    out.resumo = {
      total_parados: Object.keys(contagem).reduce(function (s, k) {
        return s + contagem[k].qtd
      }, 0),
      vendedores_com_parados: Object.keys(contagem).length,
      enviados: out.vendedores.filter(function (v) {
        return v.enviado
      }).length,
      sem_janela: out.vendedores.filter(function (v) {
        return v.parados > 0 && !v.janela_aberta
      }).length,
    }

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
