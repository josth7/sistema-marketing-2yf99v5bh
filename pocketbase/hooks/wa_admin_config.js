/// <reference path="../pb_data/types.d.ts" />
/**
 * ADMINISTRAÇÃO — avisos liga/desliga (CA-3-48, SPEC-3-010, 06/11).
 *
 * **O que a tela controla:**
 *   1. **Aviso por e-mail** — ligado/desligado e quem recebe. Padrão: desligado.
 *   2. **Resumo no WhatsApp** — destinatários, horários e dias. Padrão: desligado.
 *   3. **Quem pode responder pelo sistema** — lista de pessoas.
 *
 * **Versionado:** cada salvamento cria uma versão nova com autor. Nada é
 * sobrescrito; vale sempre a de maior `versao`. Assim dá para ver quem ligou o
 * quê e voltar atrás.
 *
 * **Só a gestão** lê e escreve (escopo `*`). Vendedor não vê esta tela.
 *
 * Rotas:
 *   GET  /backend/v1/admin/config             → configuração atual + histórico
 *   POST /backend/v1/admin/config             → salva (cria versão nova)
 *   POST /backend/v1/admin/config/voltar      → volta para uma versão
 *
 * JSVM: helpers INLINE.
 */
routerAdd(
  'GET',
  '/backend/v1/admin/config',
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

    function lerL(raw) {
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
    const hoje = new Date().toISOString().slice(0, 10)

    // ---------- só gestão ----------
    var ehGestao = false
    try {
      const meus = app.findRecordsByFilter(
        app.findCollectionByNameOrId('access_grants'),
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )
      for (const g of meus) {
        const de = String(g.get('valid_from') || '')
        const ate = String(g.get('valid_until') || '')
        if (de !== '' && de.slice(0, 10) > hoje) continue
        if (ate !== '' && ate.slice(0, 10) < hoje) continue
        const esc = lerL(g.get('scope_accounts'))
        if (Array.isArray(esc) && esc.indexOf('*') >= 0) ehGestao = true
      }
    } catch (e0) {}
    if (!ehGestao) return e.json(403, { ok: false, erro: 'só a gestão' })

    const out = { ok: true, atual: null, historico: [], pessoas: [] }

    var vs = []
    try {
      vs = app.findRecordsByFilter(app.findCollectionByNameOrId('admin_config'), '', '', 200, 0)
    } catch (e1) {
      out.ok = false
      out.erro = String(e1).slice(0, 140)
      return e.json(200, out)
    }

    vs.sort(function (a, b) {
      return Number(b.get('versao') || 0) - Number(a.get('versao') || 0)
    })

    for (const v of vs) {
      // SPEC-4-003: os registros do interruptor da agência (versao <= 0) não são
      // versões desta tela
      if (
        String(v.get('observacao') || '') === 'agencia_le_conversas' &&
        Number(v.get('versao') || 0) <= 0
      )
        continue
      const item = {
        id: v.id,
        versao: Number(v.get('versao') || 0),
        email_ativo: v.get('email_ativo') === true,
        // CA-3-112: chave do aviso ao vendedor (nasce ligada)
        aviso_vendedor_ativo: v.get('aviso_vendedor_ativo') !== false,
        email_destinatarios: lerL(v.get('email_destinatarios')),
        resumo_ativo: v.get('resumo_ativo') === true,
        resumo_horarios: lerL(v.get('resumo_horarios')),
        resumo_dias: lerL(v.get('resumo_dias')),
        resumo_destinatarios: lerL(v.get('resumo_destinatarios')),
        responder_sistema: lerL(v.get('responder_sistema')),
        autor_nome: String(v.get('autor_nome') || ''),
        observacao: String(v.get('observacao') || ''),
        preco_marketing: Number(v.get('preco_marketing') || 0),
        preco_utilidade: Number(v.get('preco_utilidade') || 0),
        criado: String(v.get('created') || '').slice(0, 16),
      }
      if (!out.atual) out.atual = item
      else out.historico.push(item)
    }

    // pessoas para os seletores
    try {
      const nomes = {}
      for (const u of app.findRecordsByFilter(
        app.findCollectionByNameOrId('users'),
        '',
        '',
        300,
        0,
      )) {
        const em = String(u.get('email') || '')
        const nm = String(u.get('name') || '')
        if (em.toLowerCase().indexOf('fixture') >= 0) continue
        if (nm.toLowerCase().indexOf('fixture') >= 0) continue
        nomes[u.id] = nm || em
      }
      for (const id in nomes) out.pessoas.push({ id: id, nome: nomes[id] })
    } catch (e2) {}
    out.pessoas.sort(function (a, b) {
      return String(a.nome).localeCompare(String(b.nome))
    })
    return e.json(200, out)
  },
  $apis.requireAuth(),
)

// ==================== SALVAR ====================
routerAdd(
  'POST',
  '/backend/v1/admin/config',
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

    function lerA(raw) {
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
    const hoje = new Date().toISOString().slice(0, 10)
    var ehGestao = false
    var nomeAutor = ''
    try {
      const meus = app.findRecordsByFilter(
        app.findCollectionByNameOrId('access_grants'),
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )
      for (const g of meus) {
        const de = String(g.get('valid_from') || '')
        const ate = String(g.get('valid_until') || '')
        if (de !== '' && de.slice(0, 10) > hoje) continue
        if (ate !== '' && ate.slice(0, 10) < hoje) continue
        const esc = lerA(g.get('scope_accounts'))
        if (Array.isArray(esc) && esc.indexOf('*') >= 0) ehGestao = true
      }
      const eu = app.findRecordById('users', e.auth.id)
      nomeAutor = String(eu.get('name') || eu.get('email') || '')
    } catch (e0) {}
    if (!ehGestao) return e.json(403, { ok: false, erro: 'só a gestão altera a Administração' })

    var body = {}
    try {
      body = e.requestInfo().body || {}
    } catch (eB) {}

    // ---------- versão nova (append-only) ----------
    var maior = 0
    var vigente = null
    try {
      const vs = app.findRecordsByFilter(
        app.findCollectionByNameOrId('admin_config'),
        '',
        '',
        500,
        0,
      )
      for (const v of vs) {
        const n = Number(v.get('versao') || 0)
        if (n > maior) {
          maior = n
          vigente = v
        }
      }
    } catch (e1) {}

    // regra: e-mail só com pelo menos 1 destinatário
    const emailDest = Array.isArray(body.email_destinatarios) ? body.email_destinatarios : []
    const emailAtivo = body.email_ativo === true
    if (emailAtivo && emailDest.length === 0) {
      return e.json(422, {
        ok: false,
        erro: 'para ligar o aviso por e-mail, escolha pelo menos uma pessoa',
      })
    }
    // regra: resumo só com destinatário e horário
    const resumoDest = Array.isArray(body.resumo_destinatarios) ? body.resumo_destinatarios : []
    const resumoHor = Array.isArray(body.resumo_horarios) ? body.resumo_horarios : []
    const resumoAtivo = body.resumo_ativo === true
    if (resumoAtivo && (resumoDest.length === 0 || resumoHor.length === 0)) {
      return e.json(422, {
        ok: false,
        erro: 'para ligar o resumo, escolha quem recebe e pelo menos um horário',
      })
    }

    try {
      const col = app.findCollectionByNameOrId('admin_config')
      const nv = new Record(col)
      nv.set('versao', maior + 1)
      nv.set('email_ativo', emailAtivo)
      // CA-3-112: a chave nasce LIGADA; só desliga se a gestão desligar
      nv.set(
        'aviso_vendedor_ativo',
        body.aviso_vendedor_ativo === undefined ? true : body.aviso_vendedor_ativo === true,
      )
      nv.set('email_destinatarios', JSON.stringify(emailDest))
      nv.set('resumo_ativo', resumoAtivo)
      nv.set('resumo_horarios', JSON.stringify(resumoHor))
      nv.set('resumo_dias', JSON.stringify(Array.isArray(body.resumo_dias) ? body.resumo_dias : []))
      nv.set('resumo_destinatarios', JSON.stringify(resumoDest))
      nv.set(
        'responder_sistema',
        JSON.stringify(Array.isArray(body.responder_sistema) ? body.responder_sistema : []),
      )
      nv.set('autor_id', e.auth.id)
      nv.set('autor_nome', nomeAutor)
      // CA-3-83 (06/11): preço da mensagem em CENTAVOS, por categoria.
      // É o que permite a tela de campanha estimar o custo antes de aprovar.
      // O preço é gravado SEMPRE (0 quando não vem): antes o `!== undefined`
      // deixava passar e a versão nova nascia com o campo vazio, então a tela
      // nunca encontrava o preço e não calculava o custo.
      // CORRIGIDO (18/11): a tela de Administração não manda os preços, e o
      // salvar zerava os dois. Agora só troca o preço quando o corpo traz o
      // campo; senão repete o preço da versão vigente.
      const temPM = body.preco_marketing !== undefined && body.preco_marketing !== null
      const temPU = body.preco_utilidade !== undefined && body.preco_utilidade !== null
      const precoM = temPM
        ? Number(body.preco_marketing || 0)
        : Number((vigente && vigente.get('preco_marketing')) || 0)
      const precoU = temPU
        ? Number(body.preco_utilidade || 0)
        : Number((vigente && vigente.get('preco_utilidade')) || 0)
      nv.set('preco_marketing', isNaN(precoM) ? 0 : precoM)
      nv.set('preco_utilidade', isNaN(precoU) ? 0 : precoU)
      nv.set('observacao', String(body.observacao || '').slice(0, 300))
      app.save(nv)
      return e.json(200, {
        ok: true,
        versao: maior + 1,
        id: nv.id,
        autor: nomeAutor,
        email_ativo: emailAtivo,
        resumo_ativo: resumoAtivo,
      })
    } catch (e2) {
      return e.json(500, { ok: false, erro: 'não consegui salvar: ' + String(e2).slice(0, 140) })
    }
  },
  $apis.requireAuth(),
)

// ==================== VOLTAR PARA UMA VERSÃO ====================
routerAdd(
  'POST',
  '/backend/v1/admin/config/voltar',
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

    function lerA2(raw) {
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
    const hoje = new Date().toISOString().slice(0, 10)
    var ehGestao = false
    var nomeAutor = ''
    try {
      const meus = app.findRecordsByFilter(
        app.findCollectionByNameOrId('access_grants'),
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )
      for (const g of meus) {
        const de = String(g.get('valid_from') || '')
        const ate = String(g.get('valid_until') || '')
        if (de !== '' && de.slice(0, 10) > hoje) continue
        if (ate !== '' && ate.slice(0, 10) < hoje) continue
        const esc = lerA2(g.get('scope_accounts'))
        if (Array.isArray(esc) && esc.indexOf('*') >= 0) ehGestao = true
      }
      const eu = app.findRecordById('users', e.auth.id)
      nomeAutor = String(eu.get('name') || eu.get('email') || '')
    } catch (e0) {}
    if (!ehGestao) return e.json(403, { ok: false, erro: 'só a gestão' })

    var body = {}
    try {
      body = e.requestInfo().body || {}
    } catch (eB) {}
    const alvoVersao = Number(body.versao || 0)
    if (alvoVersao <= 0) return e.json(422, { ok: false, erro: 'informe a versão' })

    var alvo = null
    var maior = 0
    var vigenteV = null
    try {
      const vs = app.findRecordsByFilter(
        app.findCollectionByNameOrId('admin_config'),
        '',
        '',
        500,
        0,
      )
      for (const v of vs) {
        const n = Number(v.get('versao') || 0)
        if (n > maior) {
          maior = n
          vigenteV = v
        }
        if (n === alvoVersao) alvo = v
      }
    } catch (e1) {}
    if (!alvo) return e.json(404, { ok: false, erro: 'versão não encontrada' })

    // copia os valores do alvo para uma versão nova (não apaga o histórico)
    try {
      const col = app.findCollectionByNameOrId('admin_config')
      const nv = new Record(col)
      nv.set('versao', maior + 1)
      nv.set('email_ativo', alvo.get('email_ativo') === true)
      // CORRIGIDO (18/11): voltar versão desligava o aviso ao vendedor (o campo
      // não era copiado e nascia false). Mantém o valor que está valendo agora.
      nv.set(
        'aviso_vendedor_ativo',
        vigenteV ? vigenteV.get('aviso_vendedor_ativo') !== false : true,
      )
      nv.set('email_destinatarios', String(alvo.get('email_destinatarios') || '[]'))
      nv.set('resumo_ativo', alvo.get('resumo_ativo') === true)
      nv.set('resumo_horarios', String(alvo.get('resumo_horarios') || '[]'))
      nv.set('resumo_dias', String(alvo.get('resumo_dias') || '[]'))
      nv.set('resumo_destinatarios', String(alvo.get('resumo_destinatarios') || '[]'))
      nv.set('responder_sistema', String(alvo.get('responder_sistema') || '[]'))
      nv.set('autor_id', e.auth.id)
      nv.set('autor_nome', nomeAutor)
      nv.set('preco_marketing', Number(alvo.get('preco_marketing') || 0))
      nv.set('preco_utilidade', Number(alvo.get('preco_utilidade') || 0))
      nv.set('observacao', 'Voltou para a versão ' + alvoVersao)
      app.save(nv)
      return e.json(200, { ok: true, versao: maior + 1, voltou_para: alvoVersao })
    } catch (e2) {
      return e.json(500, { ok: false, erro: String(e2).slice(0, 140) })
    }
  },
  $apis.requireAuth(),
)

// ==================== INTERRUPTOR: AGÊNCIA LÊ CONVERSAS (SPEC-4-003) ====================
// "Agência pode ler conversas de clientes" — decisão da empresa (CL-040),
// padrão DESLIGADO. É POR EMPRESA (a empresa ativa de quem mexe): cada mudança
// grava um registro em admin_config com `empresa`, `observacao='agencia_le_conversas'`
// e `versao` negativa (-epoch ms; fora da sequência global de versões desta tela;
// vale a de menor número = a mais recente), acrescenta ou
// retira `read_conversas` SÓ dos grants ativos `role='agencia'` daquela empresa
// e registra em access_audit (quem, quando, valor). Tudo numa transação: se
// algo falha, nada fica salvo pela metade.
//   GET  /backend/v1/admin/agencia-conversas            → { ligado, empresa, historico }
//   POST /backend/v1/admin/agencia-conversas {ligado}   → liga/desliga
// Exige manage_access.
routerAdd(
  'GET',
  '/backend/v1/admin/agencia-conversas',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    const lerI = (r) => {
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
    const hojeI = new Date().toISOString().slice(0, 10)
    var empresaAtiva = ''
    var podeI = false
    try {
      const pedidaI = String(e.request.header.get('X-Empresa') || '')
      const empGrantI = []
      var ehDonoI = false
      for (const gI of $app.findRecordsByFilter(
        'access_grants',
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )) {
        const empGI = String(gI.get('empresa') || '')
        if (empGI !== '' && empGrantI.indexOf(empGI) < 0) empGrantI.push(empGI)
        const scI = lerI(gI.get('scope_accounts'))
        if (Array.isArray(scI) && scI.indexOf('*') >= 0) ehDonoI = true
        const deI = String(gI.get('valid_from') || '')
        const ateI = String(gI.get('valid_until') || '')
        if (deI !== '' && deI.slice(0, 10) > hojeI) continue
        if (ateI !== '' && ateI.slice(0, 10) < hojeI) continue
        const aI = lerI(gI.get('actions'))
        if (Array.isArray(aI) && aI.indexOf('manage_access') >= 0) podeI = true
      }
      if (pedidaI !== '') {
        if (!ehDonoI && empGrantI.indexOf(pedidaI) < 0) {
          return e.json(403, { ok: false, erro: 'sem acesso a esta empresa' })
        }
        empresaAtiva = pedidaI
      } else if (empGrantI.length > 0) {
        empresaAtiva = empGrantI[0]
      } else {
        const esI = $app.findRecordsByFilter('empresas', 'ativa=true', '', 1, 0)
        if (esI.length > 0) empresaAtiva = esI[0].id
      }
    } catch (eEmpI) {}
    if (!podeI)
      return e.json(403, { ok: false, erro: 'sem permissão para alterar (manage_access)' })
    if (empresaAtiva === '') return e.json(403, { ok: false, erro: 'sem empresa ativa' })

    const empQ = empresaAtiva.replace(/'/g, '')
    var ult = null
    try {
      for (const r of $app.findRecordsByFilter(
        'admin_config',
        "empresa='" + empQ + "' && observacao='agencia_le_conversas'",
        '',
        500,
        0,
      )) {
        if (!ult || Number(r.get('versao') || 0) < Number(ult.get('versao') || 0)) ult = r
      }
    } catch (eR) {}
    const historico = []
    try {
      for (const a of $app.findRecordsByFilter(
        'access_audit',
        "acao='agencia_le_conversas' && empresa='" + empQ + "'",
        '',
        200,
        0,
      )) {
        const d = lerI(a.get('detalhe'))
        var autor = ''
        try {
          autor = String(
            $app.findRecordById('users', String(a.get('actor') || '')).get('name') || '',
          )
        } catch (eU) {}
        historico.push({
          quando: String(a.get('at') || '').slice(0, 19),
          ligado: !!(d && d.ligado === true),
          grants: d && d.grants !== undefined ? d.grants : null,
          autor: autor,
        })
      }
    } catch (eA) {}
    historico.sort(function (x, y) {
      return String(y.quando).localeCompare(String(x.quando))
    })
    return e.json(200, {
      ok: true,
      empresa: empresaAtiva,
      ligado: !!ult && ult.get('agencia_le_conversas') === true,
      historico: historico,
      aviso: 'Conversas têm dados pessoais de clientes. Padrão: desligado.',
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/admin/agencia-conversas',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    const lerI = (r) => {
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
    const hojeI = new Date().toISOString().slice(0, 10)
    var empresaAtiva = ''
    var podeI = false
    try {
      const pedidaI = String(e.request.header.get('X-Empresa') || '')
      const empGrantI = []
      var ehDonoI = false
      for (const gI of $app.findRecordsByFilter(
        'access_grants',
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )) {
        const empGI = String(gI.get('empresa') || '')
        if (empGI !== '' && empGrantI.indexOf(empGI) < 0) empGrantI.push(empGI)
        const scI = lerI(gI.get('scope_accounts'))
        if (Array.isArray(scI) && scI.indexOf('*') >= 0) ehDonoI = true
        const deI = String(gI.get('valid_from') || '')
        const ateI = String(gI.get('valid_until') || '')
        if (deI !== '' && deI.slice(0, 10) > hojeI) continue
        if (ateI !== '' && ateI.slice(0, 10) < hojeI) continue
        const aI = lerI(gI.get('actions'))
        if (Array.isArray(aI) && aI.indexOf('manage_access') >= 0) podeI = true
      }
      if (pedidaI !== '') {
        if (!ehDonoI && empGrantI.indexOf(pedidaI) < 0) {
          return e.json(403, { ok: false, erro: 'sem acesso a esta empresa' })
        }
        empresaAtiva = pedidaI
      } else if (empGrantI.length > 0) {
        empresaAtiva = empGrantI[0]
      } else {
        const esI = $app.findRecordsByFilter('empresas', 'ativa=true', '', 1, 0)
        if (esI.length > 0) empresaAtiva = esI[0].id
      }
    } catch (eEmpI) {}
    if (!podeI)
      return e.json(403, { ok: false, erro: 'sem permissão para alterar (manage_access)' })
    if (empresaAtiva === '') return e.json(403, { ok: false, erro: 'sem empresa ativa' })

    var body = {}
    try {
      body = e.requestInfo().body || {}
    } catch (eB) {}
    if (body.ligado !== true && body.ligado !== false) {
      return e.json(422, {
        ok: false,
        erro: 'entrada inválida',
        campos: { ligado: 'use true ou false' },
      })
    }
    const ligar = body.ligado === true
    var nomeAutor = ''
    try {
      nomeAutor = String($app.findRecordById('users', e.auth.id).get('name') || '')
    } catch (eN) {}
    const empQ = empresaAtiva.replace(/'/g, '')
    const agoraI = new Date().toISOString()
    var alterados = 0
    try {
      $app.runInTransaction((txApp) => {
        const cfg = new Record(txApp.findCollectionByNameOrId('admin_config'))
        // versão NEGATIVA (-epoch em ms): fica fora da sequência global (que usa
        // a maior versão) e a mudança mais recente é a de menor número
        cfg.set('versao', -Date.now())
        cfg.set('empresa', empresaAtiva)
        cfg.set('observacao', 'agencia_le_conversas')
        cfg.set('agencia_le_conversas', ligar)
        cfg.set('autor_id', e.auth.id)
        cfg.set('autor_nome', nomeAutor)
        txApp.save(cfg)
        for (const g of txApp.findRecordsByFilter(
          'access_grants',
          "role='agencia' && revoked_at='' && empresa='" + empQ + "'",
          '',
          200,
          0,
        )) {
          const antes = lerI(g.get('actions'))
          if (!Array.isArray(antes)) continue
          const tem = antes.indexOf('read_conversas') >= 0
          if (ligar === tem) continue
          const depois = ligar
            ? antes.concat(['read_conversas'])
            : antes.filter(function (a) {
                return a !== 'read_conversas'
              })
          g.set('actions', JSON.stringify(depois))
          txApp.save(g)
          alterados++
        }
        const au = new Record(txApp.findCollectionByNameOrId('access_audit'))
        au.set('at', agoraI)
        au.set('actor', e.auth.id)
        au.set('acao', 'agencia_le_conversas')
        au.set('alvo', empresaAtiva)
        au.set('detalhe', { ligado: ligar, grants: alterados, config: cfg.id })
        au.set('empresa', empresaAtiva)
        txApp.save(au)
      })
    } catch (eT) {
      return e.json(500, {
        ok: false,
        erro: 'não consegui salvar (nada foi alterado): ' + String(eT).slice(0, 140),
      })
    }
    return e.json(200, {
      ok: true,
      empresa: empresaAtiva,
      ligado: ligar,
      grants_alterados: alterados,
    })
  },
  $apis.requireAuth(),
)
