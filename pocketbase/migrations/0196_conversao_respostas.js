/// <reference path="../pb_data/types.d.ts" />
/**
 * Migração 0196 — resposta das plataformas na conversão (SPEC-4-006, 24/11).
 *
 * Até aqui a venda ia para a Meta (cron wa_conversao_meta) e para o Google
 * (Maestro, rota assinada), mas a resposta da plataforma não ficava guardada:
 * não havia como provar que a venda foi ACEITA. Campos novos, só de registro:
 *   - resposta_meta (texto 400): código HTTP, events_received, fbtrace_id,
 *     código de erro e a mensagem filtrada (RN-4-16, sem telefone/e-mail/nome);
 *   - meta_events_received (número): events_received da resposta da Meta;
 *   - resposta_google (texto 400): estado e códigos de erro do conector do
 *     Google, nunca texto livre (RN-4-16).
 * Não muda quem/quando/o que é enviado.
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('conversion_events')
    const nomes = []
    try {
      for (const f of col.fields || []) nomes.push(String(f.name))
    } catch (e0) {}
    if (nomes.indexOf('resposta_meta') < 0)
      col.fields.add(new TextField({ name: 'resposta_meta', max: 400 }))
    if (nomes.indexOf('meta_events_received') < 0)
      col.fields.add(new NumberField({ name: 'meta_events_received' }))
    if (nomes.indexOf('resposta_google') < 0)
      col.fields.add(new TextField({ name: 'resposta_google', max: 400 }))
    app.save(col)
    console.log('0196: campos de resposta prontos')
  },
  (app) => {
    const col = app.findCollectionByNameOrId('conversion_events')
    for (const n of ['resposta_meta', 'meta_events_received', 'resposta_google']) {
      try {
        col.fields.removeByName(n)
      } catch (e1) {}
    }
    app.save(col)
  },
)
