/// <reference path="../pb_data/types.d.ts" />
/**
 * Migração 0193 — agência só visualiza (SPEC-4-003, decisão do consultor 23/11).
 *
 * 1. `admin_config.agencia_le_conversas` (bool, padrão false). O interruptor
 *    "Agência pode ler conversas de clientes" é POR EMPRESA: cada mudança grava
 *    um registro em admin_config com `empresa`, `observacao='agencia_le_conversas'`
 *    e `versao=0` (fica fora da sequência global de versões da Administração,
 *    que continua igual). Vale o registro mais recente da empresa; sem registro
 *    = desligado (CL-040, padrão "não").
 * 2. Grants ativos `role='agencia'`: saem `manage_*`, `write_*`,
 *    `request_analysis` e `reply_conversas` (RN-4-08); `read_conversas` sai se
 *    o interruptor da empresa do grant estiver desligado (RN-4-09).
 * 3. Grants ativos `role='vendedor'` que leem leads e conversas mas não têm
 *    `write_leads` nem `manage_leads` ganham `write_leads`. Motivo: as rotas de
 *    gravação de lead passam a exigir write_leads (RN-4-07) e quem foi
 *    cadastrado pela tela nascia só com leitura — sem isto o vendedor perderia
 *    o que já faz hoje (mover o próprio lead, marcar recontato). Ninguém ganha
 *    acesso a dado novo: a carteira continua a mesma.
 * 4. Prova (só empresa TESTE, fixture=true): conversa "não é cliente" do lead
 *    G1 (gestão fixture), sem conexão; resumo de IA fictício no lead V1.
 *
 * Cada grant alterado gera um registro em access_audit com as ações de antes
 * e de depois (acao 'spec4003_0193'). A reversão devolve as ações de antes.
 * Rodar de novo não duplica nem muda nada.
 */
migrate(
  (app) => {
    const ler = (r) => {
      try {
        if (Array.isArray(r) && r.length > 0 && typeof r[0] === 'number') {
          return JSON.parse(String.fromCharCode.apply(null, r))
        }
        if (typeof r === 'string') return r === '' ? [] : JSON.parse(r)
        return r || []
      } catch (x) {
        return []
      }
    }
    const agora = new Date().toISOString()

    // ---------- 1. campo ----------
    try {
      const colA = app.findCollectionByNameOrId('admin_config')
      const nomes = []
      try {
        for (const f of colA.fields || []) nomes.push(String(f.name))
      } catch (e0) {}
      if (nomes.indexOf('agencia_le_conversas') < 0) {
        colA.fields.add(new BoolField({ name: 'agencia_le_conversas' }))
        app.save(colA)
        console.log('0193: admin_config.agencia_le_conversas criado')
      }
    } catch (e1) {
      console.log('0193: falhou campo -> ' + String(e1).slice(0, 150))
    }

    const ligadoNa = (emp) => {
      if (!emp) return false
      try {
        const rs = app.findRecordsByFilter(
          'admin_config',
          "empresa='" + String(emp).replace(/'/g, '') + "' && observacao='agencia_le_conversas'",
          '',
          500,
          0,
        )
        var ult = null
        for (const r of rs) {
          if (!ult || String(r.get('created')) > String(ult.get('created'))) ult = r
        }
        return !!ult && ult.get('agencia_le_conversas') === true
      } catch (eL) {
        return false
      }
    }
    const proibida = (a) =>
      a.indexOf('manage_') === 0 ||
      a.indexOf('write_') === 0 ||
      a === 'request_analysis' ||
      a === 'reply_conversas'
    const colAud = app.findCollectionByNameOrId('access_audit')
    const auditar = (g, antes, depois, motivo) => {
      try {
        const au = new Record(colAud)
        au.set('at', agora)
        au.set('acao', 'spec4003_0193')
        au.set('alvo', g.id)
        au.set('detalhe', { migracao: '0193', motivo: motivo, antes: antes, depois: depois })
        au.set('empresa', String(g.get('empresa') || ''))
        app.save(au)
      } catch (eAu) {
        console.log('0193: auditoria falhou -> ' + String(eAu).slice(0, 120))
      }
    }

    // ---------- 2. agência ----------
    var nAg = 0
    try {
      const gs = app.findRecordsByFilter(
        'access_grants',
        "role='agencia' && revoked_at=''",
        '',
        200,
        0,
      )
      for (const g of gs) {
        const antes = ler(g.get('actions'))
        if (!Array.isArray(antes)) continue
        const on = ligadoNa(String(g.get('empresa') || ''))
        const depois = antes.filter((a) => !proibida(String(a)) && (a !== 'read_conversas' || on))
        if (depois.length === antes.length) continue
        g.set('actions', JSON.stringify(depois))
        app.save(g)
        auditar(g, antes, depois, 'agencia so visualiza (RN-4-08/RN-4-09)')
        nAg++
      }
    } catch (e2) {
      console.log('0193: falhou grants da agencia -> ' + String(e2).slice(0, 150))
    }
    console.log('0193: grants de agencia ajustados = ' + nAg)

    // ---------- 3. vendedores ----------
    var nV = 0
    try {
      const gs = app.findRecordsByFilter(
        'access_grants',
        "role='vendedor' && revoked_at=''",
        '',
        400,
        0,
      )
      for (const g of gs) {
        const antes = ler(g.get('actions'))
        if (!Array.isArray(antes)) continue
        if (antes.indexOf('read_leads') < 0 || antes.indexOf('read_conversas') < 0) continue
        if (antes.indexOf('write_leads') >= 0 || antes.indexOf('manage_leads') >= 0) continue
        const depois = antes.concat(['write_leads'])
        g.set('actions', JSON.stringify(depois))
        app.save(g)
        auditar(g, antes, depois, 'vendedor mantem a gravacao do proprio lead (RN-4-07)')
        nV++
      }
    } catch (e3) {
      console.log('0193: falhou grants de vendedor -> ' + String(e3).slice(0, 150))
    }
    console.log('0193: vendedores que ganharam write_leads = ' + nV)

    // ---------- 4. fixtures da prova (só TESTE) ----------
    try {
      var idTeste = ''
      const es = app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)
      if (es.length > 0) idTeste = es[0].id
      if (idTeste !== '') {
        const lg = app.findRecordsByFilter(
          'crm_leads',
          "nome='FIXTURE fechamento lead G1' && fixture=true",
          '',
          1,
          0,
        )
        const ja = app.findRecordsByFilter(
          'whatsapp_conversas',
          "contato_telefone='FIXTURE-G1' && fixture=true",
          '',
          1,
          0,
        )
        if (lg.length > 0 && ja.length === 0) {
          const c = new Record(app.findCollectionByNameOrId('whatsapp_conversas'))
          c.set('conexao', '')
          c.set('contato_telefone', 'FIXTURE-G1')
          c.set('contato_nome', 'FIXTURE conversa da gestao')
          c.set('lead', lg[0].id)
          c.set('ultima_mensagem_em', '2026-11-01 12:00:00.000Z')
          c.set('ultimo_autor', 'vendedor')
          c.set('estado', 'sem_ia')
          c.set('nao_cliente', true)
          c.set('nao_cliente_motivo', 'FIXTURE')
          c.set('fixture', true)
          c.set('empresa', idTeste)
          app.save(c)
          console.log('0193: conversa FIXTURE-G1 criada')
        }
        const lv = app.findRecordsByFilter(
          'crm_leads',
          "nome='FIXTURE fechamento lead V1' && fixture=true",
          '',
          1,
          0,
        )
        if (lv.length > 0 && String(lv[0].get('ia_resumo') || '') === '') {
          lv[0].set('ia_resumo', 'FIXTURE resumo de teste da conversa')
          lv[0].set('ia_justificativa', 'FIXTURE justificativa de teste')
          app.save(lv[0])
        }
      }
    } catch (e4) {
      console.log('0193: fixtures -> ' + String(e4).slice(0, 150))
    }
  },
  (app) => {
    const ler = (r) => {
      try {
        if (Array.isArray(r) && r.length > 0 && typeof r[0] === 'number') {
          return JSON.parse(String.fromCharCode.apply(null, r))
        }
        if (typeof r === 'string') return JSON.parse(r)
        return r || {}
      } catch (x) {
        return {}
      }
    }
    // devolve aos grants as ações de antes desta migração
    try {
      const aus = app.findRecordsByFilter('access_audit', "acao='spec4003_0193'", '', 500, 0)
      for (const au of aus) {
        const d = ler(au.get('detalhe'))
        if (!d || !Array.isArray(d.antes)) continue
        try {
          const g = app.findRecordById('access_grants', String(au.get('alvo') || ''))
          g.set('actions', JSON.stringify(d.antes))
          app.save(g)
        } catch (eG) {}
      }
      console.log('0193 revertida: ' + aus.length + ' grant(s) com as acoes de antes')
    } catch (e) {
      console.log('0193 revert: ' + String(e).slice(0, 120))
    }
  },
)
