/// <reference path="../pb_data/types.d.ts" />
/**
 * Migração 0192 — limpeza da prova da SPEC-4-003 (23/11).
 *
 * Numa rodada da prova, antes de a migração do grant retirar as ações, a conta
 * de AGÊNCIA FIXTURE (agencia.fixture.fechamento, criada na 0190) ainda tinha
 * request_analysis e manage_criteria e criou:
 *   - 1 pedido de análise em `analysis_events` (estado pendente);
 *   - 1 rascunho em `alert_criteria`.
 * Esta migração apaga SÓ o que foi criado por essa conta de teste
 * (created_by = id da agência fixture). Nenhum dado real é tocado.
 * Rodar de novo não faz nada (não acha mais registros).
 */
migrate(
  (app) => {
    var idAg = ''
    try {
      const us = app.findRecordsByFilter(
        'users',
        "email='agencia.fixture.fechamento@haisan.com.br'",
        '',
        1,
        0,
      )
      if (us.length > 0) idAg = us[0].id
    } catch (e0) {}
    if (idAg === '') {
      console.log('0192: agencia fixture nao existe — nada a limpar')
      return
    }
    for (const col of ['analysis_events', 'alert_criteria']) {
      var n = 0
      try {
        const rs = app.findRecordsByFilter(col, "created_by='" + idAg + "'", '', 50, 0)
        for (const r of rs) {
          try {
            app.delete(r)
            n++
          } catch (eD) {
            console.log('0192: nao apagou ' + col + ' -> ' + String(eD).slice(0, 120))
          }
        }
      } catch (e1) {
        console.log('0192: falhou listar ' + col + ' -> ' + String(e1).slice(0, 120))
      }
      console.log('0192: ' + col + ' apagados = ' + n)
    }
  },
  (app) => {
    console.log('0192 revertida (limpeza nao se desfaz)')
  },
)
