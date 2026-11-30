/// <reference path="../pb_data/types.d.ts" />
/**
 * Migração 0199 — etiquetas nas conversas (pedido da Sabrina, 25/11/2026:
 * "tem como criar uma função dos vendedores colocar etiqueta nas conversas?
 * porque está se perdendo muita mensagem"). Feita pelo consultor em 30/11.
 *
 * 1. `whatsapp_etiquetas`: o catálogo de etiquetas de CADA empresa (Haisan e
 *    Gol 7 não compartilham nada). Nome único por empresa (nome_chave sem
 *    acento e em minúsculas). Apagar = `ativa=false` (volta se recriar).
 * 2. `whatsapp_conversa_etiquetas`: qual etiqueta está em qual conversa, quem
 *    marcou e quando. Uma linha por conversa + etiqueta.
 *
 * Não toca em `whatsapp_conversas` (o webhook grava a conversa a cada
 * mensagem; um campo novo nela poderia ser sobrescrito por uma gravação velha).
 * Regras nulas: acesso só pelas rotas de `whatsapp_etiquetas.js`, como as
 * outras coleções. Idempotente: procura antes de criar.
 */
migrate(
  (app) => {
    var colE = null
    try {
      colE = app.findCollectionByNameOrId('whatsapp_etiquetas')
    } catch (e0) {}
    if (!colE) {
      colE = new Collection({
        name: 'whatsapp_etiquetas',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'empresa', type: 'text', required: true, max: 30 },
          { name: 'nome', type: 'text', required: true, max: 40 },
          { name: 'nome_chave', type: 'text', max: 40 },
          { name: 'cor', type: 'text', max: 20 },
          { name: 'ativa', type: 'bool' },
          { name: 'fixture', type: 'bool' },
          { name: 'criado_por', type: 'text', max: 40 },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_wa_etiquetas_nome ON whatsapp_etiquetas (empresa, fixture, nome_chave)',
          'CREATE INDEX idx_wa_etiquetas_empresa ON whatsapp_etiquetas (empresa)',
        ],
      })
      app.save(colE)
      console.log('0199: colecao whatsapp_etiquetas criada')
    }

    var colL = null
    try {
      colL = app.findCollectionByNameOrId('whatsapp_conversa_etiquetas')
    } catch (e1) {}
    if (!colL) {
      colL = new Collection({
        name: 'whatsapp_conversa_etiquetas',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'empresa', type: 'text', required: true, max: 30 },
          { name: 'conversa', type: 'text', required: true, max: 30 },
          { name: 'etiqueta', type: 'text', required: true, max: 30 },
          { name: 'por', type: 'text', max: 40 },
          { name: 'fixture', type: 'bool' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_wa_conv_etq_par ON whatsapp_conversa_etiquetas (conversa, etiqueta)',
          'CREATE INDEX idx_wa_conv_etq_empresa ON whatsapp_conversa_etiquetas (empresa, fixture)',
        ],
      })
      app.save(colL)
      console.log('0199: colecao whatsapp_conversa_etiquetas criada')
    }
  },
  (app) => {
    // reversão: some só o que esta migração criou
    for (const nome of ['whatsapp_conversa_etiquetas', 'whatsapp_etiquetas']) {
      try {
        app.delete(app.findCollectionByNameOrId(nome))
      } catch (e) {}
    }
  },
)
