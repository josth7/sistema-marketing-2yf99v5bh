/// <reference path="../pb_data/types.d.ts" />
/**
 * Migração 0200 — aviso escalonado quando o vendedor não atende (pedido da
 * Haisan no grupo, 30/11 10h23: "Caso o vendedor não realize o atendimento
 * dentro do prazo estabelecido, o sistema deverá enviar um novo alerta e, se a
 * pendência permanecer, notificar a gestão comercial"). Feito pelo consultor.
 *
 * 1. `aviso_escalonamento_config`: uma linha por empresa (e teste × real) com a
 *    chave, os dois prazos e quem da gestão recebe. NÃO usa `admin_config`
 *    (assim nenhuma versão nova da Administração precisa ser gravada).
 *    Sem linha = DESLIGADO (padrão até a Haisan responder os minutos).
 * 2. `aviso_escalonamentos`: uma linha por lead passado a um vendedor, com a
 *    etapa (aguardando → segundo_alerta → gestao; ou atendido/encerrado) e
 *    quando cada aviso saiu. É também a lista "Sem atendimento no prazo" que a
 *    gestão vê em Precisa de ação.
 * Regras nulas: acesso só pelas rotas de `wa_aviso_escalonamento.js`.
 * Idempotente: procura antes de criar.
 */
migrate(
  (app) => {
    var colC = null
    try {
      colC = app.findCollectionByNameOrId('aviso_escalonamento_config')
    } catch (e0) {}
    if (!colC) {
      colC = new Collection({
        name: 'aviso_escalonamento_config',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'empresa', type: 'text', required: true, max: 30 },
          { name: 'fixture', type: 'bool' },
          { name: 'ativo', type: 'bool' },
          { name: 'minutos_segundo_alerta', type: 'number', min: 1, max: 1440 },
          { name: 'minutos_gestao', type: 'number', min: 1, max: 2880 },
          { name: 'destinatarios', type: 'json', maxSize: 20000 },
          { name: 'so_horario', type: 'bool' },
          { name: 'ligado_em', type: 'date' },
          { name: 'atualizado_por', type: 'text', max: 40 },
          { name: 'atualizado_por_nome', type: 'text', max: 120 },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_aviso_esc_cfg_empresa ON aviso_escalonamento_config (empresa, fixture)',
        ],
      })
      app.save(colC)
      console.log('0200: colecao aviso_escalonamento_config criada (sem linhas = desligado)')
    }

    var colE = null
    try {
      colE = app.findCollectionByNameOrId('aviso_escalonamentos')
    } catch (e1) {}
    if (!colE) {
      colE = new Collection({
        name: 'aviso_escalonamentos',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'empresa', type: 'text', required: true, max: 30 },
          { name: 'fixture', type: 'bool' },
          { name: 'lead', type: 'text', required: true, max: 30 },
          { name: 'transferencia', type: 'text', required: true, max: 30 },
          { name: 'vendedor_user', type: 'text', max: 40 },
          { name: 'vendedor_nome', type: 'text', max: 120 },
          { name: 'cliente_nome', type: 'text', max: 200 },
          { name: 'cliente_telefone', type: 'text', max: 40 },
          { name: 'inicio', type: 'date' },
          { name: 'etapa', type: 'text', max: 20 },
          { name: 'segundo_alerta_em', type: 'date' },
          { name: 'segundo_alerta_estado', type: 'text', max: 40 },
          { name: 'gestao_em', type: 'date' },
          { name: 'gestao_estado', type: 'text', max: 120 },
          { name: 'atendido_em', type: 'date' },
          { name: 'motivo_fim', type: 'text', max: 120 },
          { name: 'resolvido', type: 'bool' },
          { name: 'resolvido_em', type: 'date' },
          { name: 'resolvido_por', type: 'text', max: 40 },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_aviso_esc_transf ON aviso_escalonamentos (transferencia)',
          'CREATE INDEX idx_aviso_esc_etapa ON aviso_escalonamentos (empresa, fixture, etapa)',
        ],
      })
      app.save(colE)
      console.log('0200: colecao aviso_escalonamentos criada')
    }
  },
  (app) => {
    for (const nome of ['aviso_escalonamentos', 'aviso_escalonamento_config']) {
      try {
        app.delete(app.findCollectionByNameOrId(nome))
      } catch (e) {}
    }
  },
)
