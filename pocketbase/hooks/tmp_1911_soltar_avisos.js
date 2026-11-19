/// <reference path="../pb_data/types.d.ts" />
/**
 * TEMPORÁRIO (19/11) — a pedido do Rodrigo: "envia tudo, só pare se der erro".
 * ETAPA 1: confere o "bom dia" de cada vendedor por 3 caminhos e solta UM
 * aviso guardado por vendedor (o mais recente) para a fila mandar. Se a Meta
 * aceitar, a etapa 2 solta o resto. Roda 1x, só até 14:30 UTC de 19/11.
 * Sem telefone no log.
 */
cronAdd('tmp_1911_soltar_avisos', '* * * * *', () => {
  if (new Date().toISOString() > '2026-11-19T14:30') return
  if ($app.store().get('tmp_1911_soltar_e1')) return
  $app.store().set('tmp_1911_soltar_e1', true)
  try {
    const app = $app
    const agora = Date.now()
    const d24 = new Date(agora - 24 * 3600000).toISOString().replace('T', ' ').slice(0, 19)
    const d48 = new Date(agora - 48 * 3600000).toISOString().replace('T', ' ').slice(0, 19)
    var central = null
    const vend = []
    for (const c of app.findRecordsByFilter(
      'whatsapp_conexoes',
      'ativo=true && fixture=false',
      '',
      60,
      0,
    )) {
      const papel = String(c.get('papel') || '')
      if (papel === 'central' && !central) central = c
      if (papel === 'vendedor') vend.push(c)
    }
    if (!central) {
      console.log('tmp_soltar: sem central')
      return
    }
    const cen8 = String(central.get('numero') || '')
      .replace(/\D/g, '')
      .slice(-8)
    for (const v of vend) {
      const nome = String(v.get('vendedor_nome_publico') || v.get('nome_exibicao') || '?')
      const d8 = String(v.get('numero') || '')
        .replace(/\D/g, '')
        .slice(-8)
      if (d8.length < 8) continue
      const r = {
        a_central_recebeu: '-',
        b_qualquer_conexao: '-',
        c_saida_do_vendedor_p_central: '-',
      }
      try {
        const m = app.findRecordsByFilter(
          'whatsapp_mensagens',
          "conexao='" +
            central.id +
            "' && direcao='entrada' && contato_telefone~'" +
            d8 +
            "' && created>='" +
            d24 +
            "'",
          '-created',
          1,
          0,
        )
        if (m.length) r.a_central_recebeu = String(m[0].get('created')).slice(0, 16)
      } catch (e1) {
        r.a_central_recebeu = 'erro'
      }
      try {
        const m = app.findRecordsByFilter(
          'whatsapp_mensagens',
          "direcao='entrada' && contato_telefone~'" + d8 + "' && created>='" + d24 + "'",
          '-created',
          1,
          0,
        )
        if (m.length)
          r.b_qualquer_conexao =
            String(m[0].get('created')).slice(0, 16) +
            ' cx=' +
            (String(m[0].get('conexao')) === central.id ? 'central' : 'outra')
      } catch (e2) {
        r.b_qualquer_conexao = 'erro'
      }
      try {
        if (cen8.length === 8) {
          const m = app.findRecordsByFilter(
            'whatsapp_mensagens',
            "conexao='" +
              v.id +
              "' && direcao='saida' && contato_telefone~'" +
              cen8 +
              "' && created>='" +
              d24 +
              "'",
            '-created',
            1,
            0,
          )
          if (m.length) r.c_saida_do_vendedor_p_central = String(m[0].get('created')).slice(0, 16)
        }
      } catch (e3) {
        r.c_saida_do_vendedor_p_central = 'erro'
      }

      // solta o aviso guardado MAIS RECENTE deste vendedor
      var solto = '-'
      try {
        const g = app.findRecordsByFilter(
          'whatsapp_envios',
          "motivo='aviso_vendedor' && estado='fora_da_janela_sem_modelo' && fixture=false && destino_telefone~'" +
            d8 +
            "' && created>='" +
            d48 +
            "'",
          '-created',
          1,
          0,
        )
        if (g.length) {
          g[0].set('estado', 'pendente')
          g[0].set('tentativas', 0)
          g[0].set('modo', 'texto')
          app.save(g[0])
          solto = g[0].id
        }
      } catch (e4) {
        solto = 'erro ' + String(e4).slice(0, 60)
      }
      console.log('tmp_soltar: ' + nome + ' janela=' + JSON.stringify(r) + ' solto=' + solto)
    }
  } catch (e) {
    console.log('tmp_soltar: erro ' + String(e).slice(0, 200))
  }
})
