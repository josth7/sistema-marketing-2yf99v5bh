/// <reference path="../pb_data/types.d.ts" />
/**
 * Concorrentes (fase 4, card 4) — observações manuais.
 *
 * Rotas (autenticadas):
 *   GET  /backend/v1/concorrentes/obs  → lista (read_leads ou read_analyses)
 *   POST /backend/v1/concorrentes/obs  → cria (manage_leads) na empresa ativa
 * SPEC-4-004 (23/11): o POST passou a gravar `empresa` (RN-4-14) e o teste de
 * conta fixture lia `e.auth.email` (método) — agora `getString('email')`.
 * Cadastro de concorrentes (GET/POST/PATCH /backend/v1/concorrentes) no fim.
 * JSVM: lógica INLINE; fixture separado; sort vazio (lição 22/10).
 */

routerAdd(
  'GET',
  '/backend/v1/concorrentes/obs',
  (e) => {
    // DEFEITO CORRIGIDO (16/11): a empresa vinha do GRANT da pessoa, então o
    // seletor de empresa não tinha efeito — quem tem grant na Haisan via dado
    // da Haisan mesmo com GOO7 escolhido. Agora o X-Empresa vale, desde que a
    // pessoa tenha grant naquela empresa.
    var empSel = ''
    try {
      var pedSel = String(e.request.header.get('X-Empresa') || '')
      var gsSel = $app.findRecordsByFilter(
        $app.findCollectionByNameOrId('access_grants'),
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )
      var permitidas = []
      for (const gS of gsSel) {
        var eS = ''
        try {
          eS = String(gS.get('empresa') || '')
        } catch (eSx) {}
        if (eS !== '' && permitidas.indexOf(eS) < 0) permitidas.push(eS)
      }
      // DEFEITO CORRIGIDO (16/11, 2a passada): eu validava o X-Empresa contra os
      // grants da pessoa. A Anezia só tem grant na Haisan — então, ao escolher
      // GOO7 no seletor, meu código caía no fallback e devolvia HAISAN outra vez.
      // Agora o seletor MANDA: se há X-Empresa, é essa a empresa da consulta.
      // Sem header, usa o grant (comportamento antigo).
      if (pedSel !== '') empSel = pedSel
      else if (permitidas.length > 0) empSel = permitidas[0]
    } catch (eSel) {}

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
    const hoje = new Date().toISOString().slice(0, 10)
    const colG = $app.findCollectionByNameOrId('access_grants')
    const meus = $app.findRecordsByFilter(
      colG,
      "user_id='" + e.auth.id + "' && revoked_at=''",
      '-created',
      50,
      0,
    )
    var temRead = false
    for (const g of meus) {
      const de = String(g.get('valid_from') || '')
      const ate = String(g.get('valid_until') || '')
      if (de !== '' && de.slice(0, 10) > hoje) continue
      if (ate !== '' && ate.slice(0, 10) < hoje) continue
      let acts = []
      try {
        const raw = g.get('actions')
        if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number') {
          acts = JSON.parse(String.fromCharCode.apply(null, raw))
        } else if (typeof raw === 'string') {
          acts = JSON.parse(raw)
        } else {
          acts = raw || []
        }
      } catch (e2) {}
      if (acts.indexOf('read_leads') >= 0 || acts.indexOf('read_analyses') >= 0) temRead = true
    }
    if (!temRead) {
      return e.json(403, { ok: false, erro: 'sem permissão para ver observações (read_leads)' })
    }
    const ehFixture =
      String(e.auth.getString('email') || '')
        .toLowerCase()
        .indexOf('.fixture.') >= 0
    const empLista = String(empSel || empresaAtiva).replace(/'/g, '')
    const colO = $app.findCollectionByNameOrId('concorrentes_obs')
    const registros = $app.findRecordsByFilter(
      colO,
      'fixture=' +
        (ehFixture ? 'true' : 'false') +
        (empLista !== '' ? " && empresa='" + empLista + "'" : ''),
      '',
      300,
      0,
    )
    // ordenar no cliente (sort no findRecordsByFilter lança 400 — lição 22/10)
    const lista = []
    for (const o of registros) {
      lista.push({
        id: o.id,
        concorrente: o.get('concorrente'),
        data_obs: String(o.get('data_obs') || ''),
        tipo: o.get('tipo') || 'outro',
        texto: o.get('texto'),
        canal_visto: o.get('canal_visto'),
        user_id: o.get('user_id'),
        criado_em: String(o.get('created') || ''),
      })
    }
    lista.sort(function (a, b) {
      return a.criado_em < b.criado_em ? 1 : -1
    })
    return e.json(200, { ok: true, total: lista.length, itens: lista })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/concorrentes/obs',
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
    const hoje = new Date().toISOString().slice(0, 10)
    const colG = $app.findCollectionByNameOrId('access_grants')
    const meus = $app.findRecordsByFilter(
      colG,
      "user_id='" + e.auth.id + "' && revoked_at=''",
      '-created',
      50,
      0,
    )
    var temManage = false
    for (const g of meus) {
      const de = String(g.get('valid_from') || '')
      const ate = String(g.get('valid_until') || '')
      if (de !== '' && de.slice(0, 10) > hoje) continue
      if (ate !== '' && ate.slice(0, 10) < hoje) continue
      let acts = []
      try {
        const raw = g.get('actions')
        if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number') {
          acts = JSON.parse(String.fromCharCode.apply(null, raw))
        } else if (typeof raw === 'string') {
          acts = JSON.parse(raw)
        } else {
          acts = raw || []
        }
      } catch (e2) {}
      if (acts.indexOf('manage_leads') >= 0) temManage = true
    }
    if (!temManage) {
      return e.json(403, {
        ok: false,
        erro: 'sem permissão para registrar observações (manage_leads)',
      })
    }
    const body = e.requestInfo().body || {}
    const concorrente = String(body.concorrente || '').trim()
    if (concorrente === '') {
      return e.json(422, {
        ok: false,
        erro: 'entrada inválida',
        campos: { concorrente: 'informe o concorrente' },
      })
    }
    const TIPOS = ['preco', 'lancamento', 'promocao', 'produto', 'outro']
    const tipo =
      TIPOS.indexOf(String(body.tipo || 'outro')) >= 0 ? String(body.tipo || 'outro') : 'outro'
    // SPEC-4-004 (RN-4-14): observação nova grava a empresa ativa
    if (empresaAtiva === '') {
      return e.json(403, { ok: false, erro: 'sem empresa definida para este acesso' })
    }
    const ehFixture =
      String(e.auth.getString('email') || '')
        .toLowerCase()
        .indexOf('.fixture.') >= 0
    const colO = $app.findCollectionByNameOrId('concorrentes_obs')
    const rec = new Record(colO)
    rec.set('concorrente', concorrente.slice(0, 120))
    if (body.data_obs) {
      try {
        rec.set('data_obs', String(body.data_obs))
      } catch (eD) {}
    }
    rec.set('tipo', tipo)
    rec.set(
      'texto',
      String(body.texto || '')
        .trim()
        .slice(0, 2000),
    )
    rec.set(
      'canal_visto',
      String(body.canal_visto || '')
        .trim()
        .slice(0, 80),
    )
    rec.set('user_id', e.auth.id)
    rec.set('fixture', ehFixture)
    rec.set('empresa', empresaAtiva)
    try {
      $app.save(rec)
    } catch (eSaveSolto) {
      console.log('save falhou em concorrentes.js: ' + String(eSaveSolto).slice(0, 160))
      return e.json(500, { ok: false, erro: 'falha ao gravar a observação' })
    }
    return e.json(201, { ok: true, id: rec.id })
  },
  $apis.requireAuth(),
)

// ==================== SPEC-4-004: cadastro de concorrentes ====================
// GET   /backend/v1/concorrentes        → lista da empresa ativa (read_leads ou read_analyses)
// POST  /backend/v1/concorrentes        → cria (manage_leads) — nome repetido 409, link 422
// PATCH /backend/v1/concorrentes/{id}   → edita/desativa (manage_leads)
routerAdd(
  'GET',
  '/backend/v1/concorrentes',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    // ---------- empresa ativa (CA-3-88) ----------
    var empresaAtiva = ''
    try {
      var pedidaW = String(e.request.header.get('X-Empresa') || '')
      var gsW = $app.findRecordsByFilter(
        'access_grants',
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
      }
    } catch (eEmpW) {}
    if (empresaAtiva === '') {
      return e.json(403, { ok: false, erro: 'sem empresa definida para este acesso' })
    }
    // ---------- permissão (padrão SPEC-4-003) ----------
    const lerJ = (r) => {
      try {
        return Array.isArray(r) && r.length > 0 && typeof r[0] === 'number'
          ? JSON.parse(String.fromCharCode.apply(null, r))
          : typeof r === 'string'
            ? r === ''
              ? []
              : JSON.parse(r)
            : r || []
      } catch (x) {
        return []
      }
    }
    const hojeP = new Date().toISOString().slice(0, 10)
    var podeVer = false
    for (const gP of $app.findRecordsByFilter(
      'access_grants',
      "user_id='" + e.auth.id + "' && revoked_at=''",
      '',
      60,
      0,
    )) {
      const deP = String(gP.get('valid_from') || ''),
        ateP = String(gP.get('valid_until') || '')
      if ((deP !== '' && deP.slice(0, 10) > hojeP) || (ateP !== '' && ateP.slice(0, 10) < hojeP))
        continue
      const aP = lerJ(gP.get('actions')),
        scP = lerJ(gP.get('scope_accounts')),
        papelP = String(gP.get('role') || '')
      if (
        papelP === 'management' ||
        papelP === 'gestao' ||
        (Array.isArray(scP) && scP.indexOf('*') >= 0)
      )
        podeVer = true
      if (Array.isArray(aP) && ['read_leads', 'read_analyses'].some((x) => aP.indexOf(x) >= 0))
        podeVer = true
    }
    if (!podeVer) {
      return e.json(403, {
        ok: false,
        erro: 'sem permissão para ver concorrentes (read_leads ou read_analyses)',
      })
    }
    const ehFixture =
      String(e.auth.getString('email') || '')
        .toLowerCase()
        .indexOf('.fixture.') >= 0
    const emp = empresaAtiva.replace(/'/g, '')
    const filtroBase = "empresa='" + emp + "' && fixture=" + (ehFixture ? 'true' : 'false')
    const regs = $app.findRecordsByFilter('concorrentes', filtroBase, '', 200, 0)
    // última observação de cada concorrente (casando pelo nome)
    const chaveDe = (s) =>
      String(s || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .replace(/['"\\]/g, '')
    const ultimas = {}
    try {
      for (const o of $app.findRecordsByFilter('concorrentes_obs', filtroBase, '', 500, 0)) {
        const k = chaveDe(o.get('concorrente'))
        const quando = String(o.get('data_obs') || o.get('created') || '')
        const criado = String(o.get('created') || '')
        const atual = ultimas[k]
        if (!atual || quando + criado > atual._ordem) {
          ultimas[k] = {
            _ordem: quando + criado,
            data: quando.slice(0, 10),
            tipo: String(o.get('tipo') || 'outro'),
            texto: String(o.get('texto') || ''),
            canal_visto: String(o.get('canal_visto') || ''),
          }
        }
      }
    } catch (eO) {}
    const itens = []
    for (const c of regs) {
      const u = ultimas[String(c.get('nome_chave') || '')] || null
      if (u) delete u._ordem
      itens.push({
        id: c.id,
        nome: String(c.get('nome') || ''),
        site: String(c.get('site') || ''),
        instagram: String(c.get('instagram') || ''),
        facebook: String(c.get('facebook') || ''),
        biblioteca_anuncios_url: String(c.get('biblioteca_anuncios_url') || ''),
        observacao: String(c.get('observacao') || ''),
        ativo: c.get('ativo') === true,
        criado_em: String(c.get('created') || ''),
        ultima_obs: u,
      })
    }
    itens.sort(function (a, b) {
      if (a.ativo !== b.ativo) return a.ativo ? -1 : 1
      return a.nome.localeCompare(b.nome)
    })
    var ativos = 0
    for (const i of itens) if (i.ativo) ativos++
    return e.json(200, { ok: true, total: itens.length, total_ativos: ativos, itens: itens })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/concorrentes',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    // ---------- empresa ativa (CA-3-88) ----------
    var empresaAtiva = ''
    try {
      var pedidaW = String(e.request.header.get('X-Empresa') || '')
      var gsW = $app.findRecordsByFilter(
        'access_grants',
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
      }
    } catch (eEmpW) {}
    if (empresaAtiva === '') {
      return e.json(403, { ok: false, erro: 'sem empresa definida para este acesso' })
    }
    // ---------- permissão de gravação (padrão SPEC-4-003) ----------
    const lerJ = (r) => {
      try {
        return Array.isArray(r) && r.length > 0 && typeof r[0] === 'number'
          ? JSON.parse(String.fromCharCode.apply(null, r))
          : typeof r === 'string'
            ? r === ''
              ? []
              : JSON.parse(r)
            : r || []
      } catch (x) {
        return []
      }
    }
    const hojeP = new Date().toISOString().slice(0, 10)
    var podeGravar = false
    for (const gP of $app.findRecordsByFilter(
      'access_grants',
      "user_id='" + e.auth.id + "' && revoked_at=''",
      '',
      60,
      0,
    )) {
      const deP = String(gP.get('valid_from') || ''),
        ateP = String(gP.get('valid_until') || '')
      if ((deP !== '' && deP.slice(0, 10) > hojeP) || (ateP !== '' && ateP.slice(0, 10) < hojeP))
        continue
      const aP = lerJ(gP.get('actions')),
        scP = lerJ(gP.get('scope_accounts')),
        papelP = String(gP.get('role') || '')
      if (
        papelP === 'management' ||
        papelP === 'gestao' ||
        (Array.isArray(scP) && scP.indexOf('*') >= 0)
      )
        podeGravar = true
      if (Array.isArray(aP) && aP.indexOf('manage_leads') >= 0) podeGravar = true
    }
    if (!podeGravar) {
      return e.json(403, {
        ok: false,
        erro: 'sem permissão para cadastrar concorrente (manage_leads)',
      })
    }
    const body = e.requestInfo().body || {}
    const erros = {}
    const nome = String(body.nome || '')
      .trim()
      .replace(/\s+/g, ' ')
    if (nome === '') erros.nome = 'informe o nome do concorrente'
    else if (nome.length > 120) erros.nome = 'máx. 120 caracteres'
    const links = {}
    for (const campo of ['site', 'instagram', 'facebook', 'biblioteca_anuncios_url']) {
      const v = String(body[campo] || '').trim()
      if (v === '') {
        links[campo] = ''
        continue
      }
      if (v.length > 500) erros[campo] = 'máx. 500 caracteres'
      else if (!/^https:\/\/[^\s\/?#]+\.[^\s\/?#]+([\/?#]\S*)?$/.test(v))
        erros[campo] = 'use um link completo começando com https://'
      links[campo] = v
    }
    const observacao = String(body.observacao || '').trim()
    if (observacao.length > 2000) erros.observacao = 'máx. 2000 caracteres'
    if (Object.keys(erros).length > 0) {
      return e.json(422, { ok: false, erro: 'entrada inválida', campos: erros })
    }
    const chave = nome.toLowerCase().replace(/['"\\]/g, '')
    const ehFixture =
      String(e.auth.getString('email') || '')
        .toLowerCase()
        .indexOf('.fixture.') >= 0
    const emp = empresaAtiva.replace(/'/g, '')
    const ex = $app.findRecordsByFilter(
      'concorrentes',
      "empresa='" +
        emp +
        "' && fixture=" +
        (ehFixture ? 'true' : 'false') +
        " && nome_chave='" +
        chave +
        "'",
      '',
      1,
      0,
    )
    if (ex.length > 0) {
      return e.json(409, {
        ok: false,
        erro: 'já existe um concorrente com esse nome nesta empresa',
        id: ex[0].id,
      })
    }
    const rec = new Record($app.findCollectionByNameOrId('concorrentes'))
    rec.set('nome', nome)
    rec.set('nome_chave', chave)
    rec.set('site', links.site)
    rec.set('instagram', links.instagram)
    rec.set('facebook', links.facebook)
    rec.set('biblioteca_anuncios_url', links.biblioteca_anuncios_url)
    rec.set('observacao', observacao)
    rec.set('ativo', body.ativo === false ? false : true)
    rec.set('empresa', empresaAtiva)
    rec.set('fixture', ehFixture)
    rec.set('criado_por', e.auth.id)
    try {
      $app.save(rec)
    } catch (eS) {
      // índice único (empresa, fixture, nome_chave) — corrida entre dois cadastros
      if (String(eS).toLowerCase().indexOf('unique') >= 0) {
        return e.json(409, {
          ok: false,
          erro: 'já existe um concorrente com esse nome nesta empresa',
        })
      }
      return e.json(500, { ok: false, erro: 'falha ao gravar', detalhe: String(eS).slice(0, 160) })
    }
    return e.json(201, { ok: true, id: rec.id })
  },
  $apis.requireAuth(),
)

routerAdd(
  'PATCH',
  '/backend/v1/concorrentes/{id}',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    // ---------- empresa ativa (CA-3-88) ----------
    var empresaAtiva = ''
    try {
      var pedidaW = String(e.request.header.get('X-Empresa') || '')
      var gsW = $app.findRecordsByFilter(
        'access_grants',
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
      }
    } catch (eEmpW) {}
    if (empresaAtiva === '') {
      return e.json(403, { ok: false, erro: 'sem empresa definida para este acesso' })
    }
    // ---------- permissão de gravação (padrão SPEC-4-003) ----------
    const lerJ = (r) => {
      try {
        return Array.isArray(r) && r.length > 0 && typeof r[0] === 'number'
          ? JSON.parse(String.fromCharCode.apply(null, r))
          : typeof r === 'string'
            ? r === ''
              ? []
              : JSON.parse(r)
            : r || []
      } catch (x) {
        return []
      }
    }
    const hojeP = new Date().toISOString().slice(0, 10)
    var podeGravar = false
    for (const gP of $app.findRecordsByFilter(
      'access_grants',
      "user_id='" + e.auth.id + "' && revoked_at=''",
      '',
      60,
      0,
    )) {
      const deP = String(gP.get('valid_from') || ''),
        ateP = String(gP.get('valid_until') || '')
      if ((deP !== '' && deP.slice(0, 10) > hojeP) || (ateP !== '' && ateP.slice(0, 10) < hojeP))
        continue
      const aP = lerJ(gP.get('actions')),
        scP = lerJ(gP.get('scope_accounts')),
        papelP = String(gP.get('role') || '')
      if (
        papelP === 'management' ||
        papelP === 'gestao' ||
        (Array.isArray(scP) && scP.indexOf('*') >= 0)
      )
        podeGravar = true
      if (Array.isArray(aP) && aP.indexOf('manage_leads') >= 0) podeGravar = true
    }
    if (!podeGravar) {
      return e.json(403, {
        ok: false,
        erro: 'sem permissão para editar concorrente (manage_leads)',
      })
    }
    const ehFixture =
      String(e.auth.getString('email') || '')
        .toLowerCase()
        .indexOf('.fixture.') >= 0
    var rec = null
    try {
      rec = $app.findRecordById('concorrentes', e.request.pathValue('id'))
    } catch (eF) {}
    if (
      !rec ||
      String(rec.get('empresa') || '') !== empresaAtiva ||
      (rec.get('fixture') === true) !== ehFixture
    ) {
      return e.json(404, { ok: false, erro: 'concorrente não encontrado nesta empresa' })
    }
    const body = e.requestInfo().body || {}
    const erros = {}
    if (body.nome !== undefined) {
      const nome = String(body.nome || '')
        .trim()
        .replace(/\s+/g, ' ')
      if (nome === '') erros.nome = 'informe o nome do concorrente'
      else if (nome.length > 120) erros.nome = 'máx. 120 caracteres'
      else {
        const chave = nome.toLowerCase().replace(/['"\\]/g, '')
        const ex = $app.findRecordsByFilter(
          'concorrentes',
          "empresa='" +
            empresaAtiva.replace(/'/g, '') +
            "' && fixture=" +
            (ehFixture ? 'true' : 'false') +
            " && nome_chave='" +
            chave +
            "' && id!='" +
            rec.id +
            "'",
          '',
          1,
          0,
        )
        if (ex.length > 0) {
          return e.json(409, {
            ok: false,
            erro: 'já existe um concorrente com esse nome nesta empresa',
          })
        }
        rec.set('nome', nome)
        rec.set('nome_chave', chave)
      }
    }
    for (const campo of ['site', 'instagram', 'facebook', 'biblioteca_anuncios_url']) {
      if (body[campo] === undefined) continue
      const v = String(body[campo] || '').trim()
      if (v !== '' && v.length > 500) erros[campo] = 'máx. 500 caracteres'
      else if (v !== '' && !/^https:\/\/[^\s\/?#]+\.[^\s\/?#]+([\/?#]\S*)?$/.test(v))
        erros[campo] = 'use um link completo começando com https://'
      else rec.set(campo, v)
    }
    if (body.observacao !== undefined) {
      const ob = String(body.observacao || '').trim()
      if (ob.length > 2000) erros.observacao = 'máx. 2000 caracteres'
      else rec.set('observacao', ob)
    }
    if (body.ativo !== undefined) {
      if (typeof body.ativo !== 'boolean') erros.ativo = 'use true ou false'
      else rec.set('ativo', body.ativo)
    }
    if (Object.keys(erros).length > 0) {
      return e.json(422, { ok: false, erro: 'entrada inválida', campos: erros })
    }
    try {
      $app.save(rec)
    } catch (eS) {
      if (String(eS).toLowerCase().indexOf('unique') >= 0) {
        return e.json(409, {
          ok: false,
          erro: 'já existe um concorrente com esse nome nesta empresa',
        })
      }
      return e.json(500, { ok: false, erro: 'falha ao gravar', detalhe: String(eS).slice(0, 160) })
    }
    return e.json(200, { ok: true, id: rec.id, ativo: rec.get('ativo') === true })
  },
  $apis.requireAuth(),
)
