/// <reference path="../pb_data/types.d.ts" />
/**
 * Migração 0197 — registro das execuções da rotina quinzenal (SPEC-4-008) e
 * veredito do loop (SPEC-5-001), 24/11.
 *
 * 1. cria `rotina_execucoes`: uma linha por execução (análise da quinzena,
 *    relatório quinzenal ou parecer de concorrentes), com período, início, fim,
 *    resultado (pendente|em_andamento|ok|falhou), motivo, id do que foi gerado
 *    (`analise_id`: análise, relatório ou parecer), `manual` e `fixture`.
 *    `chave` única dá a idempotência (o mesmo evento atualiza a mesma linha).
 * 2. cria `loop_vereditos`: veredito do LOOP-01 (aprovado|ajustar|reprovado),
 *    com comentário, quem deu, quando e a empresa.
 * Regras nulas nas duas: acesso só pelas rotas, como as outras coleções.
 * Só registro: apagar as coleções não muda análise, relatório nem parecer.
 * Idempotente: procura antes de criar.
 */
migrate(
  (app) => {
    var colE = null
    try {
      colE = app.findCollectionByNameOrId('rotina_execucoes')
    } catch (e0) {}
    if (!colE) {
      colE = new Collection({
        name: 'rotina_execucoes',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'rotina', type: 'text', required: true, max: 30 },
          { name: 'empresa', type: 'text', max: 30 },
          { name: 'periodo_inicio', type: 'text', max: 10 },
          { name: 'periodo_fim', type: 'text', max: 10 },
          { name: 'evento_id', type: 'text', max: 40 },
          { name: 'criado_em', type: 'text', max: 30 },
          { name: 'iniciou_em', type: 'text', max: 30 },
          { name: 'terminou_em', type: 'text', max: 30 },
          { name: 'resultado', type: 'text', required: true, max: 20 },
          { name: 'motivo', type: 'text', max: 500 },
          { name: 'analise_id', type: 'text', max: 40 },
          { name: 'manual', type: 'bool' },
          { name: 'fixture', type: 'bool' },
          { name: 'tentativas', type: 'number', onlyInt: true },
          { name: 'chave', type: 'text', required: true, max: 160 },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_rotina_exec_chave ON rotina_execucoes (chave)',
          'CREATE INDEX idx_rotina_exec_empresa ON rotina_execucoes (empresa, periodo_inicio)',
          'CREATE INDEX idx_rotina_exec_evento ON rotina_execucoes (evento_id)',
        ],
      })
      app.save(colE)
      console.log('0197: colecao rotina_execucoes criada')
    }

    var colV = null
    try {
      colV = app.findCollectionByNameOrId('loop_vereditos')
    } catch (e1) {}
    if (!colV) {
      colV = new Collection({
        name: 'loop_vereditos',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'loop', type: 'text', required: true, max: 40 },
          { name: 'veredito', type: 'text', required: true, max: 20 },
          { name: 'comentario', type: 'text', max: 2000 },
          { name: 'por', type: 'text', max: 40 },
          { name: 'por_nome', type: 'text', max: 120 },
          { name: 'em', type: 'text', max: 30 },
          { name: 'empresa', type: 'text', max: 30 },
          { name: 'fixture', type: 'bool' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE INDEX idx_loop_vereditos_empresa ON loop_vereditos (empresa, loop)'],
      })
      app.save(colV)
      console.log('0197: colecao loop_vereditos criada')
    }
  },
  (app) => {
    for (const nome of ['loop_vereditos', 'rotina_execucoes']) {
      try {
        app.delete(app.findCollectionByNameOrId(nome))
      } catch (eD) {}
    }
  },
)
