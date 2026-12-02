/// <reference path="../pb_data/types.d.ts" />
/**
 * Migração 0202 — tokens de acesso do MCP (02/12/2026, consultor).
 *
 * O MCP (`/backend/v1/mcp`, hook mcp.js) deixa um assistente de IA (ex.: o
 * Maestro) operar o sistema com as MESMAS permissões e a MESMA empresa da pessoa
 * dona do token. Guarda só o hash (sha256) do token; o token aparece uma vez,
 * na hora de gerar. Regras nulas: acesso só pelas rotas do mcp.js.
 */
migrate(
  (app) => {
    var col = null
    try {
      col = app.findCollectionByNameOrId('mcp_tokens')
    } catch (e0) {}
    if (col) {
      console.log('0202: mcp_tokens ja existia')
      return
    }
    col = new Collection({
      name: 'mcp_tokens',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'user_id', type: 'text', required: true, max: 40 },
        { name: 'nome', type: 'text', max: 60 },
        { name: 'token_hash', type: 'text', required: true, max: 128 },
        { name: 'prefixo', type: 'text', max: 12 },
        { name: 'empresa', type: 'text', max: 30 },
        { name: 'ultimo_uso_em', type: 'date' },
        { name: 'revogado_em', type: 'date' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_mcp_tokens_hash ON mcp_tokens (token_hash)',
        'CREATE INDEX idx_mcp_tokens_user ON mcp_tokens (user_id)',
      ],
    })
    app.save(col)
    console.log('0202: colecao mcp_tokens criada')
  },
  (app) => {
    console.log('0202 revertida (colecao mantida)')
  },
)
