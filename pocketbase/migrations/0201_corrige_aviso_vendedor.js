/// <reference path="../pb_data/types.d.ts" />
/**
 * Migração 0201 — o "bom dia" do vendedor volta a abrir a janela (02/12/2026, consultor).
 *
 * **O que estava errado:** o webhook grava a mensagem vendedor → central com
 * `vinculo='interno'`, mas o select `vinculo` de whatsapp_mensagens só aceitava
 * ok/sem_telefone. O save falhava em silêncio: a conversa interna aparecia na
 * aba Equipe, mas a mensagem nunca era gravada. Sem ela, todo aviso ao vendedor
 * nascia "fora da janela" e o cron wa_avisos_retidos nunca soltava nada.
 * Em 02/12 havia ~900 avisos guardados (Fábio, Elisângela, Adriana, Douglas).
 *
 * **O que faz:**
 *   1. acrescenta `interno` ao select `vinculo` de whatsapp_mensagens;
 *   2. acrescenta `bloqueado_horario` ao select `estado` de whatsapp_envios
 *      (o save do bloqueio por horário também falhava em silêncio);
 *   3. encerra os avisos ao vendedor guardados até agora (estado
 *      erro_definitivo, motivo "expirado"): são avisos velhos, muitos de
 *      clientes já atendidos, e não podem chegar todos de uma vez.
 */
migrate(
  (app) => {
    function addValor(nomeCol, nomeCampo, valor) {
      try {
        const col = app.findCollectionByNameOrId(nomeCol)
        for (const f of col.fields) {
          if (f.name !== nomeCampo) continue
          var vals = []
          try {
            vals = f.values || []
          } catch (e0) {}
          if (vals.indexOf(valor) < 0) {
            vals.push(valor)
            f.values = vals
            app.save(col)
            console.log('0201: ' + nomeCol + '.' + nomeCampo + ' += ' + valor)
          }
        }
      } catch (e1) {
        console.log('0201: falhou ' + nomeCol + ' -> ' + String(e1).slice(0, 150))
      }
    }
    addValor('whatsapp_mensagens', 'vinculo', 'interno')
    addValor('whatsapp_envios', 'estado', 'bloqueado_horario')

    var encerrados = 0
    try {
      for (var pag = 0; pag < 20; pag++) {
        const lote = app.findRecordsByFilter(
          'whatsapp_envios',
          "motivo='aviso_vendedor' && estado='fora_da_janela_sem_modelo' && fixture=false",
          '',
          500,
          0,
        )
        if (!lote || lote.length === 0) break
        for (const r of lote) {
          r.set('estado', 'erro_definitivo')
          r.set('ultimo_erro', 'expirado em 02/12: aviso antigo guardado sem janela')
          app.save(r)
          encerrados++
        }
      }
    } catch (e2) {
      console.log('0201: falhou encerrar -> ' + String(e2).slice(0, 150))
    }
    console.log('0201: avisos antigos encerrados = ' + encerrados)
  },
  (app) => {
    console.log('0201 revertida (nada a desfazer)')
  },
)
