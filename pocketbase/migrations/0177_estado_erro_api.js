/// <reference path="../pb_data/types.d.ts" />
/**
 * Migração 0177 — `fontes_estado.estado` aceita `erro_api` (20/11).
 *
 * O hook de ingestão grava `estado='erro_api'` quando a leitura ou a gravação
 * falha (RN-07), mas o select da coleção só aceitava
 * conectado | nao_conectado | erro_autenticacao | sem_dados. O `app.save` era
 * RECUSADO e o catch só registrava "falha ao atualizar estado" no log:
 *
 *   falha ao atualizar estado: GoError: estado: Invalid value erro_api.
 *
 * Resultado: quando a ingestão do Google Ads começou a falhar (19/11), o painel
 * de saúde continuou mostrando "conectado" com a data da última carga antiga.
 * Ninguém viu o problema por dois dias — não porque a falha não foi detectada,
 * mas porque o sistema não conseguia REGISTRAR a falha.
 *
 * O frontend já conhece esse estado (`src/lib/marketing/meta.ts`).
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('fontes_estado')
    const campo = col.fields.getByName('estado')
    var valores = []
    try {
      valores = Array.isArray(campo.values) ? campo.values.slice() : ['conectado']
    } catch (eV) {
      valores = ['conectado']
    }
    if (valores.indexOf('erro_api') < 0) valores.push('erro_api')
    if (valores.indexOf('sem_dados') < 0) valores.push('sem_dados')
    campo.values = valores
    app.save(col)
    console.log('0177: estado agora aceita ' + valores.join(','))
  },
  (app) => {
    console.log('0177 revertida (valores do select mantidos)')
  },
)
