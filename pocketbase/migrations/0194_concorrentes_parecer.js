/// <reference path="../pb_data/types.d.ts" />
/**
 * Migração 0194 — concorrentes cadastrados e parecer da IA (SPEC-4-004, 23/11).
 *
 * 1. cria `concorrentes` (cadastro com canais e links, único por empresa);
 * 2. cria `concorrentes_pareceres` (parecer comparativo gravado pelo Maestro
 *    pela rota assinada; nasce `rascunho`, vira `revisado`/`descartado`);
 *    regras nulas nas duas: acesso só pelas rotas, como as outras coleções;
 * 3. `analysis_events.tipo` é texto livre — o tipo `concorrentes` não precisa
 *    de mudança de schema;
 * 4. preenche `empresa` das observações antigas SEM empresa com a Haisan,
 *    exceto `fixture=true`, texto começando por "PROVA-" e as criadas por
 *    conta de teste (e-mail com "fixture" — antes desta SPEC o POST gravava
 *    `fixture=false` até para conta de teste, por ler `e.auth.email` errado).
 * Idempotente: procura antes de criar; o passo 4 só toca registro com empresa ''.
 */
migrate(
  (app) => {
    // ---------- 1. concorrentes ----------
    var colC = null
    try {
      colC = app.findCollectionByNameOrId('concorrentes')
    } catch (e0) {}
    if (!colC) {
      colC = new Collection({
        name: 'concorrentes',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'nome', type: 'text', required: true, max: 120 },
          { name: 'nome_chave', type: 'text', max: 120 },
          { name: 'site', type: 'text', max: 500 },
          { name: 'instagram', type: 'text', max: 500 },
          { name: 'facebook', type: 'text', max: 500 },
          { name: 'biblioteca_anuncios_url', type: 'text', max: 500 },
          { name: 'observacao', type: 'text', max: 2000 },
          { name: 'ativo', type: 'bool' },
          { name: 'empresa', type: 'text', max: 30 },
          { name: 'fixture', type: 'bool' },
          { name: 'criado_por', type: 'text', max: 40 },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_concorrentes_nome_empresa ON concorrentes (empresa, fixture, nome_chave)',
          'CREATE INDEX idx_concorrentes_empresa ON concorrentes (empresa)',
        ],
      })
      app.save(colC)
      console.log('0194: colecao concorrentes criada')
    }

    // ---------- 2. concorrentes_pareceres ----------
    var colP = null
    try {
      colP = app.findCollectionByNameOrId('concorrentes_pareceres')
    } catch (e1) {}
    if (!colP) {
      colP = new Collection({
        name: 'concorrentes_pareceres',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'empresa', type: 'text', max: 30 },
          { name: 'evento_id', type: 'text', required: true, max: 40 },
          { name: 'periodo_inicio', type: 'text', max: 10 },
          { name: 'periodo_fim', type: 'text', max: 10 },
          { name: 'secoes', type: 'json', maxSize: 200000 },
          { name: 'fontes', type: 'json', maxSize: 200000 },
          { name: 'modelo', type: 'text', max: 120 },
          { name: 'status', type: 'text', max: 20 },
          { name: 'rotulo', type: 'text', max: 80 },
          { name: 'gerado_em', type: 'date' },
          { name: 'revisor_id', type: 'text', max: 40 },
          { name: 'revisado_em', type: 'date' },
          { name: 'comentario_revisao', type: 'text', max: 2000 },
          { name: 'fixture', type: 'bool' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_conc_pareceres_evento ON concorrentes_pareceres (evento_id)',
          'CREATE INDEX idx_conc_pareceres_empresa ON concorrentes_pareceres (empresa)',
        ],
      })
      app.save(colP)
      console.log('0194: colecao concorrentes_pareceres criada')
    }

    // ---------- 4. empresa das observações antigas ----------
    var idHaisan = ''
    try {
      const hs = app.findRecordsByFilter('empresas', "apelido='Haisan'", '', 1, 0)
      if (hs.length > 0) idHaisan = hs[0].id
    } catch (e2) {}
    if (idHaisan === '') {
      console.log('0194: empresa Haisan nao encontrada — observacoes nao preenchidas')
      return
    }
    const contasTeste = {}
    try {
      const us = app.findRecordsByFilter('users', "email~'fixture'", '', 500, 0)
      for (const u of us) contasTeste[u.id] = true
    } catch (e3) {}
    var semEmpresa = 0
    var preenchidas = 0
    var puladas = 0
    try {
      const obs = app.findRecordsByFilter('concorrentes_obs', "empresa=''", '', 2000, 0)
      for (const o of obs) {
        semEmpresa++
        const texto = String(o.get('texto') || '')
        const ehProva =
          o.get('fixture') === true ||
          texto.trim().indexOf('PROVA-') === 0 ||
          contasTeste[String(o.get('user_id') || '')] === true
        if (ehProva) {
          puladas++
          continue
        }
        o.set('empresa', idHaisan)
        app.save(o)
        preenchidas++
      }
    } catch (e4) {
      console.log('0194: falhou preencher empresa -> ' + String(e4).slice(0, 150))
    }
    console.log(
      '0194: observacoes sem empresa=' +
        semEmpresa +
        ' preenchidas(Haisan)=' +
        preenchidas +
        ' puladas(prova/fixture)=' +
        puladas,
    )
  },
  (app) => {
    // reversão: as coleções novas não mudam nada que já existe
    for (const nome of ['concorrentes_pareceres', 'concorrentes']) {
      try {
        app.delete(app.findCollectionByNameOrId(nome))
      } catch (e) {}
    }
  },
)
