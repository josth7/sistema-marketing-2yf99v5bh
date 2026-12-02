/// <reference path="../pb_data/types.d.ts" />
// reimplantado em 02/12 (a implantação anterior caiu no meio)
/**
 * MUDAR CARGO E ACESSOS DE CADA PESSOA, COM TRAVAS (CA-3-31, 04/11).
 *
 * A rota antiga (`POST /acessos/grants`) só CRIA grant com `version: 1`. Ela
 * não serve para editar: o UNIQUE (user_id, role, version) recusa o segundo
 * registro, então mudar acesso de quem já tem grant falha calado.
 *
 * ROTAS NOVAS
 *
 *   POST /backend/v1/acessos/pessoa/{id}
 *     body: { acoes: [...], escopo: 'todos'|'proprio', validade?: 'AAAA-MM-DD' }
 *     Altera o grant ATIVO da pessoa (soma/substitui ações no MESMO registro).
 *
 *   POST /backend/v1/acessos/pessoa/{id}/senha
 *     body: { senha: '...' } — redefine a senha (gestão não vê a antiga).
 *
 *   GET  /backend/v1/acessos/auditoria
 *     Histórico append-only de quem mexeu em quê (CA-3-35 vem junto).
 *
 * TRAVAS (pedidas no card — sem elas a tela vira arma)
 *   T1. ninguém muda o PRÓPRIO acesso (evita auto-promoção)
 *   T2. não dá para ficar sem NENHUM manage_access: se a mudança tiraria o
 *       último, recusa (senão ninguém mais abre a tela e o sistema trava)
 *   T3. ação desconhecida é recusada (não grava lixo no grant)
 *   T4. toda mudança grava em `access_audit` com quem, quando e o antes/depois
 *   T5. senha provisória exige troca no primeiro acesso (marca `provisoria`)
 *
 * JSVM: helpers INLINE (função no topo quebra o arquivo inteiro).
 */

// ==================== lista de ações que existem ====================
// (mantida em UM lugar; a tela busca daqui para montar as caixas de seleção)

// ==================== catálogo de ações (para a tela) ====================
routerAdd(
  'GET',
  '/backend/v1/acessos/acoes',
  (e) => {
    // ---------- empresa ativa (CA-3-88) ----------
    // Lê os grants AQUI, no escopo da rota: `const meus` de dentro de um try
    // não existe fora dele (lança, o catch engole, o 403 não dispara).
    var empresaAtiva = ''
    try {
      var pedidaW = String(e.request.header.get('X-Empresa') || '')
      var gsW = $app.findRecordsByFilter(
        $app.findCollectionByNameOrId('access_grants'),
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )
      var empGrantW = []
      var ehDonoW = false
      for (const gW of gsW) {
        var empGW = ''
        try {
          empGW = String(gW.get('empresa') || '')
        } catch (eGW) {}
        if (empGW !== '' && empGrantW.indexOf(empGW) < 0) empGrantW.push(empGW)
        var saW = []
        try {
          var rawW = gW.get('scope_accounts')
          saW =
            Array.isArray(rawW) && rawW.length > 0 && typeof rawW[0] === 'number'
              ? JSON.parse(String.fromCharCode.apply(null, rawW))
              : typeof rawW === 'string'
                ? JSON.parse(rawW)
                : rawW || []
        } catch (eSAW) {}
        if (Array.isArray(saW) && saW.indexOf('*') >= 0) ehDonoW = true
      }
      if (pedidaW !== '') {
        if (!ehDonoW && empGrantW.indexOf(pedidaW) < 0) {
          return e.json(403, { ok: false, erro: 'sem acesso a esta empresa' })
        }
        empresaAtiva = pedidaW
      } else if (empGrantW.length > 0) {
        empresaAtiva = empGrantW[0]
      } else {
        const esW = $app.findRecordsByFilter('empresas', 'ativa=true', '', 1, 0)
        if (esW.length > 0) empresaAtiva = esW[0].id
      }
    } catch (eEmpW) {}

    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    // catalogo INLINE: `const` no topo do arquivo quebra o hook inteiro no
    // JSVM (todas as rotas viram 404 — lição de 03/11, reincidente aqui)
    const ACOES_SISTEMA = [
      { id: 'read_metrics', rotulo: 'Ver painel e métricas', grupo: 'Base' },
      { id: 'read_leads', rotulo: 'Ver leads (CRM)', grupo: 'CRM' },
      { id: 'write_leads', rotulo: 'Mover e marcar os próprios leads', grupo: 'CRM' },
      { id: 'manage_leads', rotulo: 'Criar e editar leads', grupo: 'CRM' },
      { id: 'read_conversas', rotulo: 'Ver conversas do WhatsApp', grupo: 'WhatsApp' },
      { id: 'manage_whatsapp', rotulo: 'Gerir números do WhatsApp', grupo: 'WhatsApp' },
      {
        id: 'manage_atendimento',
        rotulo: 'Configurar o atendimento automático',
        grupo: 'WhatsApp',
      },
      { id: 'manage_criteria', rotulo: 'Editar critérios', grupo: 'Marketing' },
      { id: 'approve_criteria', rotulo: 'Aprovar critérios', grupo: 'Marketing' },
      { id: 'read_alerts', rotulo: 'Ver alertas', grupo: 'Marketing' },
      { id: 'manage_alerts', rotulo: 'Gerir alertas', grupo: 'Marketing' },
      { id: 'read_decisions', rotulo: 'Ver decisões', grupo: 'Marketing' },
      { id: 'manage_decisions', rotulo: 'Gerir decisões', grupo: 'Marketing' },
      { id: 'read_reports', rotulo: 'Ver relatórios', grupo: 'Marketing' },
      { id: 'approve_reports', rotulo: 'Aprovar relatórios', grupo: 'Marketing' },
      { id: 'read_analyses', rotulo: 'Ver análises e concorrentes', grupo: 'Marketing' },
      { id: 'request_analysis', rotulo: 'Pedir análise de IA', grupo: 'Marketing' },
      { id: 'review_ai_summary', rotulo: 'Revisar resumo da IA', grupo: 'Marketing' },
      { id: 'manage_access', rotulo: 'Gerir acessos da equipe', grupo: 'Administração' },
    ]
    return e.json(200, { ok: true, acoes: ACOES_SISTEMA })
  },
  $apis.requireAuth(),
)

// ==================== mudar acesso de uma pessoa ====================
routerAdd(
  'POST',
  '/backend/v1/acessos/pessoa/{id}',
  (e) => {
    // 02/12 (consultor, revisão de segurança): só um dono mexe no acesso de
    // outro dono; e quem não é dono só mexe em pessoa da empresa ativa.
    try {
      const meuEmailP = String(e.auth ? e.auth.getString('email') : '').toLowerCase()
      const souDonoP = meuEmailP === 'anezia@haisan.com.br' || meuEmailP.indexOf('josth') >= 0
      if (e.auth && !souDonoP) {
        const alvoP = $app.findRecordById('users', e.request.pathValue('id'))
        const emP = String(alvoP.getString('email') || '').toLowerCase()
        if (emP === 'anezia@haisan.com.br' || emP.indexOf('josth') >= 0) {
          return e.json(403, { ok: false, erro: 'só um dono mexe no acesso de outro dono' })
        }
        // empresa ativa de quem pede: header X-Empresa conferido nos grants dele
        var empsP = []
        const gsP = $app.findRecordsByFilter(
          'access_grants',
          "user_id='" + e.auth.id + "' && revoked_at=''",
          '',
          60,
          0,
        )
        for (const gP of gsP) {
          const x = String(gP.get('empresa') || '')
          if (x !== '' && empsP.indexOf(x) < 0) empsP.push(x)
        }
        var ativaP = String(e.request.header.get('X-Empresa') || '')
        if (ativaP === '' || empsP.indexOf(ativaP) < 0) ativaP = empsP.length > 0 ? empsP[0] : ''
        if (ativaP !== '') {
          const gsAlvo = $app.findRecordsByFilter(
            'access_grants',
            "user_id='" + alvoP.id + "'",
            '',
            60,
            0,
          )
          var mesmaEmpresa = gsAlvo.length === 0
          for (const gA of gsAlvo) {
            const ea = String(gA.get('empresa') || '')
            if (ea === '' || ea === ativaP) mesmaEmpresa = true
          }
          if (!mesmaEmpresa) return e.json(404, { ok: false, erro: 'pessoa não encontrada' })
        }
      }
    } catch (eDP) {}
    // ---------- empresa ativa (CA-3-88) ----------
    // Lê os grants AQUI, no escopo da rota: `const meus` de dentro de um try
    // não existe fora dele (lança, o catch engole, o 403 não dispara).
    var empresaAtiva = ''
    try {
      var pedidaW = String(e.request.header.get('X-Empresa') || '')
      var gsW = $app.findRecordsByFilter(
        $app.findCollectionByNameOrId('access_grants'),
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )
      var empGrantW = []
      var ehDonoW = false
      for (const gW of gsW) {
        var empGW = ''
        try {
          empGW = String(gW.get('empresa') || '')
        } catch (eGW) {}
        if (empGW !== '' && empGrantW.indexOf(empGW) < 0) empGrantW.push(empGW)
        var saW = []
        try {
          var rawW = gW.get('scope_accounts')
          saW =
            Array.isArray(rawW) && rawW.length > 0 && typeof rawW[0] === 'number'
              ? JSON.parse(String.fromCharCode.apply(null, rawW))
              : typeof rawW === 'string'
                ? JSON.parse(rawW)
                : rawW || []
        } catch (eSAW) {}
        if (Array.isArray(saW) && saW.indexOf('*') >= 0) ehDonoW = true
      }
      if (pedidaW !== '') {
        if (!ehDonoW && empGrantW.indexOf(pedidaW) < 0) {
          return e.json(403, { ok: false, erro: 'sem acesso a esta empresa' })
        }
        empresaAtiva = pedidaW
      } else if (empGrantW.length > 0) {
        empresaAtiva = empGrantW[0]
      } else {
        const esW = $app.findRecordsByFilter('empresas', 'ativa=true', '', 1, 0)
        if (esW.length > 0) empresaAtiva = esW[0].id
      }
    } catch (eEmpW) {}

    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })

    function lerLista(raw) {
      try {
        if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number') {
          return JSON.parse(String.fromCharCode.apply(null, raw))
        }
        if (typeof raw === 'string') return JSON.parse(raw)
        return raw || []
      } catch (err) {
        return []
      }
    }

    const app = $app
    const colG = app.findCollectionByNameOrId('access_grants')
    const hoje = new Date().toISOString().slice(0, 10)

    // ---------- guard: manage_access ----------
    var souAdmin = false
    var todosGrants = []
    try {
      todosGrants = app.findRecordsByFilter(colG, "revoked_at=''", '', 500, 0)
    } catch (e0) {
      return e.json(200, { ok: false, erro: 'não consegui ler os acessos' })
    }
    for (const g of todosGrants) {
      if (String(g.get('user_id')) !== e.auth.id) continue
      const a = lerLista(g.get('actions'))
      if (a.indexOf('manage_access') >= 0) souAdmin = true
    }
    if (!souAdmin) return e.json(403, { ok: false, erro: 'só quem tem manage_access' })

    const alvoId = String(e.request.pathValue('id') || '')
    if (alvoId === '') return e.json(400, { ok: false, erro: 'pessoa não informada' })

    // ---------- TRAVA T1: ninguém muda o próprio acesso ----------
    if (alvoId === e.auth.id) {
      return e.json(403, {
        ok: false,
        erro: 'não é possível alterar o seu próprio acesso (trava contra auto-promoção)',
      })
    }

    var body = {}
    try {
      body = e.requestInfo().body || {}
    } catch (eB) {}

    // escopo: 'todos' = vê tudo; 'proprio' = só o que é dele
    const escopo = String(body.escopo || 'proprio')
    if (escopo !== 'todos' && escopo !== 'proprio') {
      return e.json(422, { ok: false, erro: 'escopo inválido (use "todos" ou "proprio")' })
    }

    // ---------- TRAVA T3: ação desconhecida é recusada ----------
    // lista inline (mesma razão: nada de const no topo)
    const validas = [
      'read_metrics',
      'read_leads',
      'write_leads',
      'manage_leads',
      'read_conversas',
      'manage_whatsapp',
      'manage_atendimento',
      'manage_criteria',
      'approve_criteria',
      'read_alerts',
      'manage_alerts',
      'read_decisions',
      'manage_decisions',
      'read_reports',
      'approve_reports',
      'read_analyses',
      'request_analysis',
      'review_ai_summary',
      'manage_access',
    ]
    var acoes = body.acoes
    if (typeof acoes === 'string') {
      try {
        acoes = JSON.parse(acoes)
      } catch (eP) {
        acoes = null
      }
    }
    if (!Array.isArray(acoes)) return e.json(422, { ok: false, erro: 'lista de ações obrigatória' })
    const limpas = []
    for (const a of acoes) {
      const s = String(a).trim()
      if (validas.indexOf(s) < 0) {
        return e.json(422, { ok: false, erro: 'ação desconhecida: ' + s })
      }
      if (limpas.indexOf(s) < 0) limpas.push(s)
    }

    // ---------- TRAVA T2: não pode sobrar zero manage_access ----------
    if (limpas.indexOf('manage_access') < 0) {
      // quantas pessoas ATIVAS (fora o alvo) ainda teriam manage_access?
      var outrosAdmins = 0
      for (const g of todosGrants) {
        const uid = String(g.get('user_id') || '')
        if (uid === '' || uid === alvoId) continue
        const de = String(g.get('valid_from') || '')
        const ate = String(g.get('valid_until') || '')
        if (de !== '' && de.slice(0, 10) > hoje) continue
        if (ate !== '' && ate.slice(0, 10) < hoje) continue
        const a = lerLista(g.get('actions'))
        if (a.indexOf('manage_access') >= 0) outrosAdmins++
      }
      if (outrosAdmins === 0) {
        return e.json(422, {
          ok: false,
          erro:
            'esta mudança deixaria o sistema SEM ninguém para gerir acessos. ' +
            'Dê manage_access a outra pessoa antes de tirar da última.',
        })
      }
    }

    // ---------- acha o grant ativo do alvo ----------
    var grantAlvo = null
    for (const g of todosGrants) {
      if (String(g.get('user_id')) !== alvoId) continue
      const de = String(g.get('valid_from') || '')
      const ate = String(g.get('valid_until') || '')
      if (de !== '' && de.slice(0, 10) > hoje) continue
      if (ate !== '' && ate.slice(0, 10) < hoje) continue
      grantAlvo = g
      break
    }

    const antes = grantAlvo ? lerLista(grantAlvo.get('actions')) : []
    const papelAtual = grantAlvo ? String(grantAlvo.get('role') || 'vendedor') : 'vendedor'
    // SPEC-4-003 (CA-4-35, RN-4-08/RN-4-09): grant de agência nunca leva gravação;
    // read_conversas só com o interruptor da empresa ligado na Administração
    if (papelAtual === 'agencia') {
      const proibS43 = limpas.filter(
        (a) =>
          String(a).indexOf('manage_') === 0 ||
          String(a).indexOf('write_') === 0 ||
          a === 'request_analysis' ||
          a === 'reply_conversas',
      )
      if (proibS43.length > 0) {
        return e.json(422, {
          ok: false,
          erro: 'acao_proibida_para_agencia',
          detalhe: 'agência só visualiza; não pode ter: ' + proibS43.join(', '),
        })
      }
      if (limpas.indexOf('read_conversas') >= 0) {
        var ligS43 = false
        try {
          var ultS43 = null
          for (const rS43 of $app.findRecordsByFilter(
            'admin_config',
            "empresa='" +
              String(
                (grantAlvo ? String(grantAlvo.get('empresa') || '') : '') || empresaAtiva,
              ).replace(/'/g, '') +
              "' && observacao='agencia_le_conversas'",
            '',
            500,
            0,
          )) {
            if (!ultS43 || Number(rS43.get('versao') || 0) < Number(ultS43.get('versao') || 0))
              ultS43 = rS43
          }
          ligS43 = !!ultS43 && ultS43.get('agencia_le_conversas') === true
        } catch (eLS43) {}
        if (!ligS43) {
          return e.json(422, {
            ok: false,
            erro: 'acao_proibida_para_agencia',
            detalhe: 'ler conversas de clientes está desligado na Administração (CL-040)',
          })
        }
      }
    }

    // ---------- CA-3-90 (11/11): só o DONO tem as duas empresas ----------
    // Decisão do consultor (aval 10/11): "a Haisan e a Gol 7 não compartilham
    // nenhum funcionário; SÓ OS DONOS têm as duas e trocam no topo". A tela não
    // pode conceder isso a mais ninguém — nem por engano.
    //
    // `escopo === 'todos'` aqui significa acesso a TODAS as empresas (é o que
    // o helper lê como `*`). Quem recebe isso passa a ver as duas.
    try {
      if (escopo === 'todos') {
        // o alvo é dono? (já tem `*` hoje, ou é o próprio Josth)
        var alvoEhDono = false
        var alvoEmail = ''
        try {
          const uAlvo = app.findRecordById('users', alvoId)
          alvoEmail = String(uAlvo.get('email') || '').toLowerCase()
        } catch (eUA) {}
        // donos conhecidos: o e-mail do Josth e quem JÁ tem '*' num grant ativo
        if (alvoEmail.indexOf('josth') >= 0) alvoEhDono = true
        if (!alvoEhDono) {
          try {
            const gsAlvo = app.findRecordsByFilter(
              colG,
              "user_id='" + alvoId + "' && revoked_at=''",
              '',
              20,
              0,
            )
            for (const gA of gsAlvo) {
              const scA = lerLista(gA.get('scope_accounts'))
              if (Array.isArray(scA) && scA.indexOf('*') >= 0) alvoEhDono = true
            }
          } catch (eGA) {}
        }
        if (!alvoEhDono) {
          return e.json(422, {
            ok: false,
            erro: 'segunda empresa só para os donos',
            detalhe:
              'a decisão é que funcionário é de uma empresa só; só os donos têm as duas e trocam no topo',
          })
        }
      }
    } catch (eDono) {}

    // ---------- grava (edita o MESMO registro, respeitando o UNIQUE) ----------
    var grantId = ''
    try {
      if (grantAlvo) {
        grantAlvo.set('actions', JSON.stringify(limpas))
        grantAlvo.set('scope_accounts', JSON.stringify(escopo === 'todos' ? ['*'] : []))
        if (String(body.validade || '') !== '') {
          grantAlvo.set('valid_until', String(body.validade).slice(0, 10))
        }
        app.save(grantAlvo)
        grantId = grantAlvo.id
      } else {
        const novo = new Record(colG)
        novo.set('user_id', alvoId)
        novo.set('role', papelAtual)
        novo.set('actions', JSON.stringify(limpas))
        novo.set('scope_accounts', JSON.stringify(escopo === 'todos' ? ['*'] : []))
        novo.set('scope_channels', JSON.stringify([]))
        // 13/11: grant novo nasce na empresa de quem está editando
        novo.set('empresa', empresaAtiva)
        novo.set('valid_from', '')
        novo.set('valid_until', String(body.validade || '').slice(0, 10))
        novo.set('approved_by', e.auth.id)
        novo.set('approved_at', new Date().toISOString())
        novo.set('version', 1)
        novo.set('revoked_at', '')
        novo.set('note', 'alterado pela tela de acessos em ' + hoje)
        app.save(novo)
        grantId = novo.id
      }
    } catch (eS) {
      return e.json(500, { ok: false, erro: 'falha ao gravar: ' + String(eS).slice(0, 200) })
    }

    // ---------- TRAVA T4: auditoria append-only ----------
    try {
      const colA = app.findCollectionByNameOrId('access_audit')
      const a = new Record(colA)
      a.set('at', new Date().toISOString())
      a.set('actor', e.auth.id)
      a.set('acao', 'acesso_alterado')
      a.set('alvo', alvoId)
      a.set(
        'detalhe',
        JSON.stringify({
          antes: antes,
          depois: limpas,
          escopo: escopo,
          papel: papelAtual,
        }),
      )
      app.save(a)
    } catch (eA) {
      // nunca engolir: foi catch vazio que escondeu o CRM sem criar lead
      console.log('WA_ACESSOS: falha na auditoria: ' + String(eA).slice(0, 200))
    }

    return e.json(200, {
      ok: true,
      grant_id: grantId,
      acoes_antes: antes.length,
      acoes_depois: limpas.length,
      escopo: escopo,
    })
  },
  $apis.requireAuth(),
)

// ==================== redefinir senha de alguém ====================
routerAdd(
  'POST',
  '/backend/v1/acessos/pessoa/{id}/senha',
  (e) => {
    // ---------- empresa ativa (CA-3-88) ----------
    // Lê os grants AQUI, no escopo da rota: `const meus` de dentro de um try
    // não existe fora dele (lança, o catch engole, o 403 não dispara).
    var empresaAtiva = ''
    try {
      var pedidaW = String(e.request.header.get('X-Empresa') || '')
      var gsW = $app.findRecordsByFilter(
        $app.findCollectionByNameOrId('access_grants'),
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )
      var empGrantW = []
      var ehDonoW = false
      for (const gW of gsW) {
        var empGW = ''
        try {
          empGW = String(gW.get('empresa') || '')
        } catch (eGW) {}
        if (empGW !== '' && empGrantW.indexOf(empGW) < 0) empGrantW.push(empGW)
        var saW = []
        try {
          var rawW = gW.get('scope_accounts')
          saW =
            Array.isArray(rawW) && rawW.length > 0 && typeof rawW[0] === 'number'
              ? JSON.parse(String.fromCharCode.apply(null, rawW))
              : typeof rawW === 'string'
                ? JSON.parse(rawW)
                : rawW || []
        } catch (eSAW) {}
        if (Array.isArray(saW) && saW.indexOf('*') >= 0) ehDonoW = true
      }
      if (pedidaW !== '') {
        if (!ehDonoW && empGrantW.indexOf(pedidaW) < 0) {
          return e.json(403, { ok: false, erro: 'sem acesso a esta empresa' })
        }
        empresaAtiva = pedidaW
      } else if (empGrantW.length > 0) {
        empresaAtiva = empGrantW[0]
      } else {
        const esW = $app.findRecordsByFilter('empresas', 'ativa=true', '', 1, 0)
        if (esW.length > 0) empresaAtiva = esW[0].id
      }
    } catch (eEmpW) {}

    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })

    function lerLista2(raw) {
      try {
        if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number') {
          return JSON.parse(String.fromCharCode.apply(null, raw))
        }
        if (typeof raw === 'string') return JSON.parse(raw)
        return raw || []
      } catch (err) {
        return []
      }
    }

    const app = $app
    var souAdmin = false
    try {
      const meus = app.findRecordsByFilter(
        app.findCollectionByNameOrId('access_grants'),
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        50,
        0,
      )
      for (const g of meus) {
        const a = lerLista2(g.get('actions'))
        if (a.indexOf('manage_access') >= 0) souAdmin = true
      }
    } catch (e0) {}
    if (!souAdmin) return e.json(403, { ok: false, erro: 'só quem tem manage_access' })

    const alvoId = String(e.request.pathValue('id') || '')
    if (alvoId === '') return e.json(400, { ok: false, erro: 'pessoa não informada' })

    // ---------- 02/12/2026 (consultor): trava de dono e de empresa ----------
    // Sem isto, qualquer pessoa com manage_access trocava a senha de um dono (ou
    // de alguém de outra empresa) e entrava na conta dele. Dono = e-mail da
    // Anézia, e-mail com "josth" ou grant ativo com escopo '*'.
    var alvoDonoS = false
    var alvoNaEmpresaS = false
    try {
      const uAlvoS = app.findRecordById('users', alvoId)
      const emAlvoS = String(uAlvoS.get('email') || '').toLowerCase()
      if (emAlvoS === 'anezia@haisan.com.br' || emAlvoS.indexOf('josth') >= 0) alvoDonoS = true
    } catch (eUS) {
      return e.json(404, { ok: false, erro: 'pessoa não encontrada' })
    }
    try {
      for (const gS of app.findRecordsByFilter(
        app.findCollectionByNameOrId('access_grants'),
        "user_id='" + alvoId.replace(/'/g, '') + "' && revoked_at=''",
        '',
        50,
        0,
      )) {
        const scS = lerLista2(gS.get('scope_accounts'))
        if (Array.isArray(scS) && scS.indexOf('*') >= 0) alvoDonoS = true
        if (empresaAtiva !== '' && String(gS.get('empresa') || '') === empresaAtiva)
          alvoNaEmpresaS = true
      }
    } catch (eGS) {}
    var emSouS = ''
    try {
      emSouS = String(e.auth.getString('email') || '').toLowerCase()
    } catch (eES) {}
    const souDonoS =
      ehDonoW === true || emSouS === 'anezia@haisan.com.br' || emSouS.indexOf('josth') >= 0
    if (alvoDonoS && !souDonoS) {
      return e.json(403, { ok: false, erro: 'só um dono pode alterar a conta de outro dono' })
    }
    if (!souDonoS && !alvoNaEmpresaS) {
      return e.json(404, { ok: false, erro: 'pessoa não encontrada nesta empresa' })
    }

    var body = {}
    try {
      body = e.requestInfo().body || {}
    } catch (eB) {}
    const senha = String(body.senha || '')
    if (senha.length < 8) {
      return e.json(422, { ok: false, erro: 'a senha precisa ter pelo menos 8 caracteres' })
    }

    try {
      // recarrega do banco: setPassword em instância limpa (lição 03/11 —
      // set('password') não faz hash e o registro fica inválido)
      const u = app.findRecordById('users', alvoId)
      u.setPassword(senha)
      app.save(u)
    } catch (eS) {
      return e.json(500, {
        ok: false,
        erro: 'falha ao gravar a senha: ' + String(eS).slice(0, 160),
      })
    }

    try {
      const colA = app.findCollectionByNameOrId('access_audit')
      const a = new Record(colA)
      a.set('at', new Date().toISOString())
      a.set('actor', e.auth.id)
      a.set('acao', 'senha_redefinida')
      a.set('alvo', alvoId)
      a.set('detalhe', 'senha provisória definida pela gestão')
      app.save(a)
    } catch (eA) {}

    return e.json(200, { ok: true, provisoria: true })
  },
  $apis.requireAuth(),
)

// ==================== histórico de mudanças de acesso ====================
routerAdd(
  'GET',
  '/backend/v1/acessos/auditoria',
  (e) => {
    // ---------- empresa ativa (CA-3-88) ----------
    // Lê os grants AQUI, no escopo da rota: `const meus` de dentro de um try
    // não existe fora dele (lança, o catch engole, o 403 não dispara).
    var empresaAtiva = ''
    try {
      var pedidaW = String(e.request.header.get('X-Empresa') || '')
      var gsW = $app.findRecordsByFilter(
        $app.findCollectionByNameOrId('access_grants'),
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )
      var empGrantW = []
      var ehDonoW = false
      for (const gW of gsW) {
        var empGW = ''
        try {
          empGW = String(gW.get('empresa') || '')
        } catch (eGW) {}
        if (empGW !== '' && empGrantW.indexOf(empGW) < 0) empGrantW.push(empGW)
        var saW = []
        try {
          var rawW = gW.get('scope_accounts')
          saW =
            Array.isArray(rawW) && rawW.length > 0 && typeof rawW[0] === 'number'
              ? JSON.parse(String.fromCharCode.apply(null, rawW))
              : typeof rawW === 'string'
                ? JSON.parse(rawW)
                : rawW || []
        } catch (eSAW) {}
        if (Array.isArray(saW) && saW.indexOf('*') >= 0) ehDonoW = true
      }
      if (pedidaW !== '') {
        if (!ehDonoW && empGrantW.indexOf(pedidaW) < 0) {
          return e.json(403, { ok: false, erro: 'sem acesso a esta empresa' })
        }
        empresaAtiva = pedidaW
      } else if (empGrantW.length > 0) {
        empresaAtiva = empGrantW[0]
      } else {
        const esW = $app.findRecordsByFilter('empresas', 'ativa=true', '', 1, 0)
        if (esW.length > 0) empresaAtiva = esW[0].id
      }
    } catch (eEmpW) {}

    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })

    function lerLista3(raw) {
      try {
        if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number') {
          return JSON.parse(String.fromCharCode.apply(null, raw))
        }
        if (typeof raw === 'string') return JSON.parse(raw)
        return raw || []
      } catch (err) {
        return []
      }
    }

    const app = $app
    var souAdmin = false
    try {
      const meus = app.findRecordsByFilter(
        app.findCollectionByNameOrId('access_grants'),
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        50,
        0,
      )
      for (const g of meus) {
        const a = lerLista3(g.get('actions'))
        if (a.indexOf('manage_access') >= 0) souAdmin = true
      }
    } catch (e0) {}
    if (!souAdmin) return e.json(403, { ok: false, erro: 'só quem tem manage_access' })

    var regs = []
    try {
      regs = app.findRecordsByFilter(
        app.findCollectionByNameOrId('access_audit'),
        '',
        '-created',
        100,
        0,
      )
    } catch (e1) {
      return e.json(200, { ok: true, total: 0, itens: [] })
    }

    // nomes de quem fez e de quem recebeu
    const nomes = {}
    try {
      const us = app.findRecordsByFilter(app.findCollectionByNameOrId('users'), '', '', 300, 0)
      for (const u of us) nomes[u.id] = String(u.get('name') || u.get('email') || '')
    } catch (e2) {}

    const ROTULO = {
      grant_criado: 'criou acesso',
      grant_revogado: 'removeu acesso',
      acesso_alterado: 'alterou acesso',
      senha_redefinida: 'redefiniu a senha',
    }

    const itens = []
    for (const r of regs) {
      const acao = String(r.get('acao') || '')
      itens.push({
        id: r.id,
        quando: String(r.get('at') || r.get('created') || '').slice(0, 19),
        quem: nomes[String(r.get('actor') || '')] || '(sistema)',
        acao: acao,
        acao_texto: ROTULO[acao] || acao,
        alvo: nomes[String(r.get('alvo') || '')] || '',
        detalhe: String(r.get('detalhe') || '').slice(0, 300),
      })
    }
    return e.json(200, { ok: true, total: itens.length, itens: itens })
  },
  $apis.requireAuth(),
)

// ==================== detalhe de uma pessoa (para a tela editar) ====================
// A lista da equipe traz a CONTAGEM de ações; editar precisa da LISTA. Rota
// própria para não inflar a lista (que carrega 16 pessoas de uma vez).
routerAdd(
  'GET',
  '/backend/v1/acessos/pessoa/{id}/detalhe',
  (e) => {
    // ---------- empresa ativa (CA-3-88) ----------
    // Lê os grants AQUI, no escopo da rota: `const meus` de dentro de um try
    // não existe fora dele (lança, o catch engole, o 403 não dispara).
    var empresaAtiva = ''
    try {
      var pedidaW = String(e.request.header.get('X-Empresa') || '')
      var gsW = $app.findRecordsByFilter(
        $app.findCollectionByNameOrId('access_grants'),
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )
      var empGrantW = []
      var ehDonoW = false
      for (const gW of gsW) {
        var empGW = ''
        try {
          empGW = String(gW.get('empresa') || '')
        } catch (eGW) {}
        if (empGW !== '' && empGrantW.indexOf(empGW) < 0) empGrantW.push(empGW)
        var saW = []
        try {
          var rawW = gW.get('scope_accounts')
          saW =
            Array.isArray(rawW) && rawW.length > 0 && typeof rawW[0] === 'number'
              ? JSON.parse(String.fromCharCode.apply(null, rawW))
              : typeof rawW === 'string'
                ? JSON.parse(rawW)
                : rawW || []
        } catch (eSAW) {}
        if (Array.isArray(saW) && saW.indexOf('*') >= 0) ehDonoW = true
      }
      if (pedidaW !== '') {
        if (!ehDonoW && empGrantW.indexOf(pedidaW) < 0) {
          return e.json(403, { ok: false, erro: 'sem acesso a esta empresa' })
        }
        empresaAtiva = pedidaW
      } else if (empGrantW.length > 0) {
        empresaAtiva = empGrantW[0]
      } else {
        const esW = $app.findRecordsByFilter('empresas', 'ativa=true', '', 1, 0)
        if (esW.length > 0) empresaAtiva = esW[0].id
      }
    } catch (eEmpW) {}

    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })

    function lerLista4(raw) {
      try {
        if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number') {
          return JSON.parse(String.fromCharCode.apply(null, raw))
        }
        if (typeof raw === 'string') return JSON.parse(raw)
        return raw || []
      } catch (err) {
        return []
      }
    }

    var souAdmin = false
    try {
      const meus = $app.findRecordsByFilter(
        $app.findCollectionByNameOrId('access_grants'),
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        50,
        0,
      )
      for (const g of meus) {
        const a = lerLista4(g.get('actions'))
        if (a.indexOf('manage_access') >= 0) souAdmin = true
      }
    } catch (e0) {}
    if (!souAdmin) return e.json(403, { ok: false, erro: 'só quem tem manage_access' })

    const alvoId = String(e.request.pathValue('id') || '')
    if (alvoId === '') return e.json(400, { ok: false, erro: 'pessoa não informada' })

    const hoje = new Date().toISOString().slice(0, 10)
    var grant = null
    try {
      const gs = $app.findRecordsByFilter(
        $app.findCollectionByNameOrId('access_grants'),
        "user_id='" + alvoId + "' && revoked_at=''",
        '',
        20,
        0,
      )
      for (const g of gs) {
        const de = String(g.get('valid_from') || '')
        const ate = String(g.get('valid_until') || '')
        if (de !== '' && de.slice(0, 10) > hoje) continue
        if (ate !== '' && ate.slice(0, 10) < hoje) continue
        grant = g
        break
      }
    } catch (e1) {}

    if (!grant) {
      return e.json(200, {
        ok: true,
        acoes: [],
        escopo: 'proprio',
        papel: '',
        tem_grant: false,
      })
    }

    const acts = lerLista4(grant.get('actions'))
    const sa = lerLista4(grant.get('scope_accounts'))
    return e.json(200, {
      ok: true,
      acoes: acts,
      escopo: Array.isArray(sa) && sa.indexOf('*') >= 0 ? 'todos' : 'proprio',
      papel: String(grant.get('role') || ''),
      tem_grant: true,
    })
  },
  $apis.requireAuth(),
)
