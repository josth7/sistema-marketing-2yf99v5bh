/// <reference path="../pb_data/types.d.ts" />
/**
 * Migração 0176 — remove métricas com data FUTURA (20/11).
 *
 * Durante o diagnóstico da ingestão do Google Ads (20/11) eu testei o upsert
 * enviando linhas de sonda em datas fixas. Uma delas caiu em 21/11, dia que
 * ainda não existe no relatório: o upsert não encontrou o registro e CRIOU,
 * deixando uma linha fantasma em `metricas_diarias` (impressões 2, gasto 0).
 *
 * Esta migração apaga apenas registros de `metricas_diarias` cuja data está no
 * futuro — um dia futuro não pode ter métrica real de nenhuma fonte. Nada de
 * dado real é tocado.
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('metricas_diarias')
    var amanha = new Date()
    amanha.setUTCDate(amanha.getUTCDate() + 1)
    const corte = amanha.toISOString().slice(0, 10) + ' 00:00:00'
    var alvos = []
    try {
      alvos = app.findRecordsByFilter(col, "data >= '" + corte + "'", '', 200, 0)
    } catch (eF) {
      console.log('0176: filtro falhou: ' + String(eF).slice(0, 120))
      return
    }
    var apagados = 0
    for (const r of alvos) {
      console.log(
        '0176: apagando data futura ' +
          String(r.get('data')) +
          ' campanha=' +
          String(r.get('campanha_id')),
      )
      try {
        app.delete(r)
        apagados++
      } catch (eD) {}
    }
    console.log('0176: registros futuros apagados = ' + apagados)
  },
  (app) => {
    console.log('0176 revertida (nada a restaurar)')
  },
)
