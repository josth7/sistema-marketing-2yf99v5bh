/// <reference path="../pb_data/types.d.ts" />
/**
 * Migração 0195 — checklist de UTM e pixel por rota de captura (SPEC-4-005, 23/11).
 *
 * Cria `instrumentacao_rotas`: uma linha por empresa e rota (meta_ads,
 * google_ads, site, whatsapp, instagram) mais a linha `geral` (% de leads com
 * origem e a contagem de "origem não registrada"). Quem grava é o cálculo
 * diário (hook instrumentacao.js) e a marcação manual (manage_criteria).
 * Regras nulas: acesso só pelas rotas, como as outras coleções.
 * Não toca em nenhum dado existente. Idempotente (procura antes de criar).
 */
migrate(
  (app) => {
    var col = null
    try {
      col = app.findCollectionByNameOrId('instrumentacao_rotas')
    } catch (e0) {}
    if (col) return
    col = new Collection({
      name: 'instrumentacao_rotas',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'empresa', type: 'text', required: true, max: 30 },
        { name: 'rota', type: 'text', required: true, max: 20 },
        { name: 'pct_origem', type: 'number' },
        { name: 'pct_campanha', type: 'number' },
        { name: 'conversoes_30d', type: 'number' },
        { name: 'leads_7d', type: 'number' },
        { name: 'leads_com_campanha', type: 'number' },
        { name: 'leads_com_origem', type: 'number' },
        { name: 'sem_origem', type: 'number' },
        { name: 'sem_rota', type: 'number' },
        { name: 'manual', type: 'json', maxSize: 20000 },
        { name: 'estado', type: 'text', max: 10 },
        { name: 'motivos', type: 'json', maxSize: 20000 },
        { name: 'acao_sugerida', type: 'text', max: 1000 },
        { name: 'calculado_em', type: 'date' },
        { name: 'ultima_falha_em', type: 'date' },
        { name: 'ultima_falha', type: 'text', max: 300 },
        { name: 'vermelho_desde', type: 'date' },
        { name: 'fixture', type: 'bool' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_instr_rotas_empresa_rota ON instrumentacao_rotas (empresa, rota)',
      ],
    })
    app.save(col)
    console.log('0195: colecao instrumentacao_rotas criada')
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('instrumentacao_rotas'))
    } catch (e) {}
  },
)
