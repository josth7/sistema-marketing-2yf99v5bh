/// <reference path="../pb_data/types.d.ts" />
/**
 * TELA DE CONVERSÕES — CA-3-65 (SPEC-3-014, 06/11).
 *
 * **O problema que ela resolve:** a venda fecha, a conversão entra na fila e
 * ninguém sabe se chegou na Meta. Se falha, falha em silêncio — o anúncio
 * continua otimizando com dado errado e o dinheiro segue sendo gasto.
 *
 * **O que a tela mostra, por venda:**
 *   - cliente, valor e quando;
 *   - **estado** na Meta (pendente/enviado/erro);
 *   - **o erro legível** quando falhou (código + texto da Meta);
 *   - **reenviar** para os erros, sem duplicar o evento.
 *
 * Rotas:
 *   GET  /backend/v1/crm/conversoes          → lista com estado por plataforma
 *   POST /backend/v1/crm/conversoes/reenviar → {id} volta para a fila
 */
routerAdd(
  'GET',
  '/backend/v1/crm/conversoes',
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
    var ehGestao = false
    // SPEC-4-006: a gestão do elenco de teste (empresa TESTE) vê só as
    // conversões fixture=true; ninguém real muda de acesso
    const ehFixtureT = String(e.auth.getString('email') || '').indexOf('.fixture.') >= 0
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
        const papelT = String(g.get('role') || '')
        if (ehFixtureT && (papelT === 'management' || papelT === 'gestao')) ehGestao = true
      }
    } catch (e0) {}
    if (!ehGestao) return e.json(404, { ok: false, erro: 'não encontrado' })

    const out = {
      ok: true,
      total: 0,
      contagem: { pendente: 0, enviado: 0, erro: 0 },
      itens: [],
    }

    var convs = []
    try {
      convs = app.findRecordsByFilter(
        app.findCollectionByNameOrId('conversion_events'),
        'fixture=' + (ehFixtureT ? 'true' : 'false'),
        '',
        2000,
        0,
      )
    } catch (e1) {
      out.ok = false
      out.erro = String(e1).slice(0, 140)
      return e.json(200, out)
    }

    // nomes dos clientes (uma leitura só)
    const nomesLead = {}
    try {
      for (const l of app.findRecordsByFilter(
        app.findCollectionByNameOrId('crm_leads'),
        '',
        '',
        12000,
        0,
      )) {
        nomesLead[l.id] = {
          nome: String(l.get('nome') || ''),
          telefone: String(l.get('telefone') || ''),
        }
      }
    } catch (e2) {}

    // estado "de leitura" a partir do valor gravado
    function rotulo(st) {
      const s = String(st || '').toLowerCase()
      if (s === 'sent' || s === 'enviado') return 'enviado'
      if (s === 'erro' || s === 'error') return 'erro'
      return 'pendente'
    }

    for (const c of convs) {
      const est = rotulo(c.get('estado'))
      out.contagem[est]++
      const leadId = String(c.get('lead_id') || '')
      const info = nomesLead[leadId] || { nome: '', telefone: '' }
      // erro legível: código + texto quando houver
      const err = String(c.get('ultimo_erro') || '')
      out.itens.push({
        id: c.id,
        lead: leadId,
        cliente: info.nome || '(lead apagado)',
        telefone: info.telefone,
        valor: Number(c.get('valor') || 0),
        estado_meta: est,
        estado_google: String(c.get('estado_google') || 'nao_configurado'),
        erro: err.slice(0, 200),
        erro_legivel: err !== '' ? traduzErro(err) : '',
        event_id: String(c.get('event_id') || ''),
        tentativas: Number(c.get('tentativas') || 0),
        enviado_em: String(c.get('enviado_em') || '').slice(0, 16),
        criado: String(c.get('created') || '').slice(0, 16),
        // SPEC-4-006 (CA-4-23): resposta resumida de cada plataforma, já sem
        // dado pessoal (RN-4-16, filtrada na gravação)
        resposta_meta: String(c.get('resposta_meta') || ''),
        meta_events_received: Number(c.get('meta_events_received') || 0) || 0,
        resposta_google: String(c.get('resposta_google') || ''),
        erro_google: String(c.get('erro_google') || ''),
        enviado_google_em: String(c.get('enviado_google_em') || '').slice(0, 16),
        tem_gclid: String(c.get('gclid') || '') !== '',
        tem_hash_google: String(c.get('ph_google_sha256') || '') !== '',
      })
    }

    function traduzErro(t) {
      const s = String(t || '')
      if (s.indexOf('401') >= 0 || s.indexOf('403') >= 0) {
        return 'Token recusado pela Meta — precisa renovar o acesso'
      }
      if (s.indexOf('429') >= 0) return 'Limite de envios da Meta — tentando de novo'
      if (s.indexOf('190') >= 0) return 'Token da Meta expirou'
      if (s.indexOf('100') >= 0) return 'A Meta recusou os dados do evento (campo inválido)'
      if (s.indexOf('lead') >= 0) return 'O lead desta venda não existe mais'
      return s
    }

    // mais recentes primeiro
    out.itens.sort(function (a, b) {
      return String(b.criado).localeCompare(String(a.criado))
    })
    out.total = out.itens.length
    return e.json(200, out)
  },
  $apis.requireAuth(),
)

// ==================== REENVIAR ====================
routerAdd(
  'POST',
  '/backend/v1/crm/conversoes/reenviar',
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
    // SPEC-4-003 (RN-4-07, 23/11): rota que GRAVA exige ação de gravação (antes bastava login ou leitura)
    var podeGravarS43 = false
    try {
      const hojeS43 = new Date().toISOString().slice(0, 10)
      const lerS43 = (r) => {
        try {
          return Array.isArray(r) && r.length > 0 && typeof r[0] === 'number'
            ? JSON.parse(String.fromCharCode.apply(null, r))
            : typeof r === 'string'
              ? JSON.parse(r)
              : r || []
        } catch (x) {
          return []
        }
      }
      for (const gS43 of $app.findRecordsByFilter(
        'access_grants',
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )) {
        const deS43 = String(gS43.get('valid_from') || ''),
          ateS43 = String(gS43.get('valid_until') || '')
        if (
          (deS43 !== '' && deS43.slice(0, 10) > hojeS43) ||
          (ateS43 !== '' && ateS43.slice(0, 10) < hojeS43)
        )
          continue
        const aS43 = lerS43(gS43.get('actions')),
          scS43 = lerS43(gS43.get('scope_accounts')),
          papelS43 = String(gS43.get('role') || '')
        if (
          papelS43 === 'management' ||
          papelS43 === 'gestao' ||
          (Array.isArray(scS43) && scS43.indexOf('*') >= 0)
        )
          podeGravarS43 = true
        if (Array.isArray(aS43) && ['manage_leads'].some((x) => aS43.indexOf(x) >= 0))
          podeGravarS43 = true
      }
    } catch (eS43) {}
    if (!podeGravarS43)
      return e.json(403, { ok: false, erro: 'sem permissão para alterar (manage_leads)' })

    var body = {}
    try {
      body = e.requestInfo().body || {}
    } catch (eB) {}
    const id = String(body.id || '')
    if (id === '') return e.json(422, { ok: false, erro: 'informe a conversão' })

    var conv = null
    try {
      conv = $app.findRecordById('conversion_events', id)
    } catch (e1) {
      return e.json(404, { ok: false, erro: 'conversão não encontrada' })
    }

    // reenviar NÃO cria evento novo: volta a MESMA conversão para a fila,
    // com o MESMO event_id — assim a Meta deduplica se já tiver recebido.
    try {
      conv.set('estado', 'pending')
      conv.set('tentativas', 0)
      conv.set('ultimo_erro', '')
      $app.save(conv)
    } catch (e2) {
      return e.json(500, { ok: false, erro: 'não consegui reenviar: ' + String(e2).slice(0, 120) })
    }

    return e.json(200, {
      ok: true,
      id: id,
      estado: 'pending',
      event_id: String(conv.get('event_id') || ''),
      aviso: 'voltou para a fila; o envio acontece nos próximos 5 minutos',
    })
  },
  $apis.requireAuth(),
)
