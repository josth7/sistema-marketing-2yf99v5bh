/// <reference path="../pb_data/types.d.ts" />
/**
 * 0181 — CRIA `dedupe_key` em `crm_lead_events` (23/11).
 *
 * O DEFEITO QUE ISSO RESOLVE
 *
 * A coleção `crm_lead_events` NÃO tem o campo `dedupe_key`. Toda gravação que
 * fazia `ev.set('dedupe_key', ...)` era DESCARTADA em silêncio — o PocketBase
 * ignora campo inexistente sem erro. Duas consequências graves:
 *
 *   1. o "já avisei este lead?" nunca funcionou: a busca por
 *      `dedupe_key='aviso_lead_novo|<lead>'` sempre voltava vazia, então o
 *      sistema não sabia que já tinha avisado;
 *   2. a minha própria verificação de hoje deu resultado errado ("0 avisados"
 *      quando o e-mail tinha saído), porque ela procurava esse campo.
 *
 * É o mesmo erro que já apareceu outras vezes neste projeto: **campo que não
 * existe não dá erro, o registro simplesmente perde aquele dado.**
 *
 * A migração acrescenta o campo. NÃO preenche nada: os avisos antigos ficam
 * sem chave, e é isso que a coluna nova passa a evitar daqui para frente.
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('crm_lead_events')

    var jaTem = false
    try {
      for (const f of col.fields || []) {
        if (String(f.name) === 'dedupe_key') jaTem = true
      }
    } catch (e0) {}

    if (jaTem) {
      console.log('0181: dedupe_key ja existe — nada a fazer')
      return
    }

    try {
      // campo como plain object (lição do projeto: construtor tipado some)
      col.fields.add(new TextField({ name: 'dedupe_key', max: 200 }))
      app.save(col)
      console.log('0181: campo dedupe_key CRIADO em crm_lead_events')
    } catch (e1) {
      console.log('0181: NAO criei -> ' + String(e1).slice(0, 200))
    }
  },
  (app) => {},
)
