/// <reference path="../pb_data/types.d.ts" />
/**
 * Migração 0190 — elenco de teste do fechamento (SPEC-4-001, 23/11).
 *
 * Cria, SÓ na empresa TESTE, as contas de prova usadas da SPEC-4-001 até a
 * SPEC-5-004, todas com `.fixture.` no e-mail (o CRM separa fixture de real
 * por isso):
 *   - vendedor  → read_leads, read_conversas, write_leads; escopo próprio;
 *                 conexão de WhatsApp `fixture=true`, papel vendedor, criada
 *                 DESLIGADA (ativo=false). A prova liga e desliga a conexão
 *                 pela rota fixture `/backend/v1/fixtures/elenco/conexao`.
 *   - gestao    → cargo management (manage_access, manage_criteria,
 *                 review_ai_summary, request_analysis + leitura e gravação de leads)
 *   - agencia   → cargo agencia, cópia das ações do grant `role='agencia'` real
 *   - leitor    → só read_leads e read_conversas
 *   - semleitura→ sem read_leads (caminho de erro 403 do TDD)
 * Leads fixture na TESTE: 2 do vendedor e 1 da gestão.
 *
 * Senha: lida do segredo SENHA_FIXTURE_FECHAMENTO (nunca no código).
 * Rodar de novo não duplica (procura antes de criar).
 * Não toca em nenhum dado da Haisan ou da Gol 7.
 */
migrate(
  (app) => {
    var senha = ''
    try {
      senha = String($secrets.get('SENHA_FIXTURE_FECHAMENTO') || '')
    } catch (eS) {}
    if (senha === '') {
      console.log('0190: segredo SENHA_FIXTURE_FECHAMENTO ausente — nada criado')
      return
    }
    var idTeste = ''
    try {
      const es = app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)
      if (es.length > 0) idTeste = es[0].id
    } catch (e0) {}
    if (idTeste === '') {
      console.log('0190: empresa TESTE nao existe — abortando')
      return
    }

    // ações da agência real (cópia lida na hora)
    var acoesAgencia = ['read_metrics', 'read_leads', 'read_conversas']
    try {
      const ga = app.findRecordsByFilter(
        'access_grants',
        "role='agencia' && revoked_at=''",
        '',
        1,
        0,
      )
      if (ga.length > 0) {
        const raw = ga[0].get('actions')
        var lido = []
        if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number') {
          lido = JSON.parse(String.fromCharCode.apply(null, raw))
        } else if (typeof raw === 'string') {
          lido = JSON.parse(raw)
        } else {
          lido = raw || []
        }
        if (Array.isArray(lido) && lido.length > 0) acoesAgencia = lido
      }
    } catch (eA) {
      console.log('0190: nao leu grant da agencia -> ' + String(eA).slice(0, 120))
    }

    const elenco = [
      {
        chave: 'vendedor',
        email: 'vendedor.fixture.fechamento@haisan.com.br',
        nome: 'FIXTURE Vendedor (fechamento)',
        role: 'vendedor',
        acoes: ['read_leads', 'read_conversas', 'write_leads'],
      },
      {
        chave: 'gestao',
        email: 'gestao.fixture.fechamento@haisan.com.br',
        nome: 'FIXTURE Gestão (fechamento)',
        role: 'management',
        acoes: [
          'read_metrics',
          'read_leads',
          'read_conversas',
          'read_reports',
          'read_analyses',
          'read_decisions',
          'read_alerts',
          'write_leads',
          'manage_leads',
          'manage_access',
          'manage_criteria',
          'review_ai_summary',
          'request_analysis',
        ],
      },
      {
        chave: 'agencia',
        email: 'agencia.fixture.fechamento@haisan.com.br',
        nome: 'FIXTURE Agência (fechamento)',
        role: 'agencia',
        acoes: acoesAgencia,
      },
      {
        chave: 'leitor',
        email: 'leitor.fixture.fechamento@haisan.com.br',
        nome: 'FIXTURE Leitor (fechamento)',
        role: 'leitor',
        acoes: ['read_leads', 'read_conversas'],
      },
      {
        chave: 'semleitura',
        email: 'semleitura.fixture.fechamento@haisan.com.br',
        nome: 'FIXTURE Sem leitura de leads (fechamento)',
        role: 'leitor',
        acoes: ['read_metrics'],
      },
    ]

    const ids = {}
    const colU = app.findCollectionByNameOrId('users')
    const colG = app.findCollectionByNameOrId('access_grants')
    for (const p of elenco) {
      var u = null
      try {
        const us = app.findRecordsByFilter('users', "email='" + p.email + "'", '', 1, 0)
        if (us.length > 0) u = us[0]
      } catch (e1) {}
      if (!u) {
        try {
          u = new Record(colU)
          u.set('email', p.email)
          u.set('emailVisibility', false)
          u.set('name', p.nome)
          u.set('verified', true)
          u.setPassword(senha)
          app.save(u)
          console.log('0190: conta ' + p.chave + ' criada')
        } catch (e2) {
          console.log('0190: falhou conta ' + p.chave + ' -> ' + String(e2).slice(0, 150))
          continue
        }
      }
      ids[p.chave] = u.id
      try {
        const ja = app.findRecordsByFilter(
          colG,
          "user_id='" + u.id + "' && revoked_at=''",
          '',
          1,
          0,
        )
        const g = ja.length > 0 ? ja[0] : new Record(colG)
        g.set('user_id', u.id)
        g.set('role', p.role)
        g.set('actions', JSON.stringify(p.acoes))
        g.set('scope_accounts', JSON.stringify([]))
        g.set('scope_channels', JSON.stringify([]))
        g.set('empresa', idTeste)
        g.set('approved_at', new Date().toISOString())
        g.set('version', 1)
        g.set('revoked_at', '')
        g.set('note', 'elenco de teste do fechamento (SPEC-4-001); revogar na SPEC-5-004')
        app.save(g)
      } catch (e3) {
        console.log('0190: falhou grant ' + p.chave + ' -> ' + String(e3).slice(0, 150))
      }
    }

    // conexão fixture do vendedor (DESLIGADA; a prova liga e desliga)
    if (ids.vendedor) {
      try {
        const colC = app.findCollectionByNameOrId('whatsapp_conexoes')
        const cx = app.findRecordsByFilter(
          colC,
          "vendedor_user='" + ids.vendedor + "' && fixture=true",
          '',
          1,
          0,
        )
        if (cx.length === 0) {
          const c = new Record(colC)
          c.set('papel', 'vendedor')
          c.set('numero', '')
          c.set('session_id', '')
          c.set('nome_exibicao', 'FIXTURE vendedor fechamento')
          c.set('vendedor_user', ids.vendedor)
          c.set('vendedor_nome_publico', 'FIXTURE')
          c.set('ativo', false)
          c.set('fixture', true)
          c.set('apresentacao_ativa', false)
          c.set('guardar_historico', false)
          c.set('empresa', idTeste)
          app.save(c)
          console.log('0190: conexao fixture do vendedor criada (desligada)')
        }
      } catch (e4) {
        console.log('0190: falhou conexao -> ' + String(e4).slice(0, 150))
      }
    }

    // leads fixture na TESTE: 2 do vendedor, 1 da gestão
    const leads = [
      { nome: 'FIXTURE fechamento lead V1', dono: ids.vendedor },
      { nome: 'FIXTURE fechamento lead V2', dono: ids.vendedor },
      { nome: 'FIXTURE fechamento lead G1', dono: ids.gestao },
    ]
    const colL = app.findCollectionByNameOrId('crm_leads')
    for (const l of leads) {
      if (!l.dono) continue
      try {
        const ja = app.findRecordsByFilter(colL, "nome='" + l.nome + "' && fixture=true", '', 1, 0)
        if (ja.length > 0) continue
        const r = new Record(colL)
        r.set('nome', l.nome)
        r.set('status', 'entrada_lead')
        r.set('owner_id', l.dono)
        r.set('fixture', true)
        r.set('empresa', idTeste)
        r.set('observacoes', 'elenco de teste do fechamento')
        app.save(r)
      } catch (e5) {
        console.log('0190: falhou lead ' + l.nome + ' -> ' + String(e5).slice(0, 150))
      }
    }
    console.log('0190: pronto')
  },
  (app) => {
    console.log('0190 revertida (contas ficam; revogacao na SPEC-5-004)')
  },
)
