/// <reference path="../pb_data/types.d.ts" />
/**
 * TEMPORÁRIO (19/11) — diagnóstico SÓ DE LEITURA, a pedido do Rodrigo:
 * "checa se as mensagens pros vendedores estão chegando normal".
 * Lê os avisos ao vendedor das últimas 48h, cruza com o retorno da Meta
 * (whatsapp_eventos por wa_message_id) e escreve UM resumo no log, por
 * vendedor. Não grava nada. Roda uma vez e só até 14:00 UTC de 19/11.
 * Sem telefone no log: só o nome público do vendedor.
 */
cronAdd('tmp_1911_diag_avisos', '* * * * *', () => {
  if (new Date().toISOString() > '2026-11-19T14:00') return
  if ($app.store().get('tmp_1911_diag_avisos')) return
  $app.store().set('tmp_1911_diag_avisos', true)
  try {
    const app = $app
    const agora = Date.now()
    const desde = new Date(agora - 48 * 3600000).toISOString().replace('T', ' ').slice(0, 19)
    const desde24 = new Date(agora - 24 * 3600000).toISOString().replace('T', ' ').slice(0, 19)

    // vendedores: fim do número -> nome público
    const vend = {}
    var central = null
    for (const c of app.findRecordsByFilter(
      'whatsapp_conexoes',
      'ativo=true && fixture=false',
      '',
      60,
      0,
    )) {
      const papel = String(c.get('papel') || '')
      if (papel === 'central' && !central) central = c
      if (papel !== 'vendedor') continue
      const d = String(c.get('numero') || '').replace(/\D/g, '')
      if (d.length < 8) continue
      vend[d.slice(-8)] = {
        nome: String(c.get('vendedor_nome_publico') || c.get('nome_exibicao') || '?'),
        apresentacao: c.get('apresentacao_ativa') === true,
      }
    }

    const envs = app.findRecordsByFilter(
      'whatsapp_envios',
      "motivo='aviso_vendedor' && fixture=false && created>='" + desde + "'",
      '-created',
      500,
      0,
    )
    const porV = {}
    for (const e of envs) {
      const d8 = String(e.get('destino_telefone') || '')
        .replace(/\D/g, '')
        .slice(-8)
      const nome = vend[d8] ? vend[d8].nome : 'outro(' + d8.slice(-4) + ')'
      if (!porV[nome])
        porV[nome] = { total: 0, ultimas24h: 0, estado: {}, meta: {}, erros: {}, ultimo: '' }
      const p = porV[nome]
      p.total++
      const cr = String(e.get('created') || '')
      if (cr >= desde24) p.ultimas24h++
      if (cr > p.ultimo) p.ultimo = cr.slice(0, 16)
      const st = String(e.get('estado') || '?')
      p.estado[st] = (p.estado[st] || 0) + 1
      const ue = String(e.get('ultimo_erro') || '')
      if (ue !== '') p.erros[ue.slice(0, 40)] = (p.erros[ue.slice(0, 40)] || 0) + 1
      // retorno da Meta
      const wid = String(e.get('wa_message_id') || '')
      if (st === 'enviado' && wid !== '') {
        var fim = 'sem_retorno'
        try {
          const evs = app.findRecordsByFilter(
            'whatsapp_eventos',
            "ref_id='" + wid.replace(/'/g, '') + "'",
            '',
            20,
            0,
          )
          var ordem = { sent: 1, delivered: 2, read: 3, failed: 9 }
          var melhor = 0
          for (const ev of evs) {
            const r = String(ev.get('resultado') || ev.get('evento') || '').toLowerCase()
            var k = 0
            for (const nm in ordem) if (r.indexOf(nm) >= 0) k = Math.max(k, ordem[nm])
            if (k > melhor) {
              melhor = k
              fim = r.slice(0, 20)
              if (k === 9) fim = 'failed ' + String(ev.get('codigo_erro') || '').slice(0, 40)
            }
          }
        } catch (eEv) {
          fim = 'consulta_falhou'
        }
        p.meta[fim] = (p.meta[fim] || 0) + 1
      }
    }

    // janela de 24h: o vendedor falou com a central nas últimas 24h?
    const janela = {}
    if (central) {
      for (const d8 in vend) {
        try {
          const m = app.findRecordsByFilter(
            'whatsapp_mensagens',
            "conexao='" +
              central.id +
              "' && direcao='entrada' && contato_telefone~'" +
              d8 +
              "' && created>='" +
              desde24 +
              "'",
            '-created',
            1,
            0,
          )
          janela[vend[d8].nome] =
            m.length > 0 ? 'aberta (' + String(m[0].get('created')).slice(0, 16) + ')' : 'fechada'
        } catch (eJ) {
          janela[vend[d8].nome] = '?'
        }
      }
    }

    console.log('tmp_1911_diag_avisos: total=' + envs.length + ' desde=' + desde)
    for (const n in porV)
      console.log('tmp_1911_diag_avisos: ' + n + ' -> ' + JSON.stringify(porV[n]))
    console.log('tmp_1911_diag_avisos: janela24h=' + JSON.stringify(janela))
    const ap = {}
    for (const d8 in vend) ap[vend[d8].nome] = vend[d8].apresentacao
    console.log('tmp_1911_diag_avisos: apresentacao_ativa=' + JSON.stringify(ap))
  } catch (e) {
    console.log('tmp_1911_diag_avisos: erro ' + String(e).slice(0, 200))
  }
})
