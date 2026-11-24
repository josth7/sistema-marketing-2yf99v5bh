/// <reference path="../pb_data/types.d.ts" />
/**
 * Sessão e permissões — alimenta o login da interface (30/10).
 *
 * GET /backend/v1/wa/sessao
 *   { autenticado, user, papeis, pode[], menu[], provisoria }
 *
 * `pode` é a soma das ações de todos os grants válidos do usuário — é
 * exatamente o que a interface deve mostrar. Quem não tem a ação não vê a
 * aba (e o servidor recusa a rota de qualquer forma).
 *
 * CORREÇÃO (30/10, v2): cada módulo declara uma LISTA de ações aceitas (OR).
 * A v1 mapeou o CRM (tela Leads) para `read_metrics`, e o vendedor tem
 * `read_leads` — resultado: o CRM não aparecia para o vendedor, que é
 * justamente quem mais precisa dele. Agora `/leads` aceita `read_leads` OU
 * `read_metrics`.
 */

routerAdd(
  'GET',
  '/backend/v1/wa/sessao',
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

    if (!e.auth)
      return e.json(401, { ok: false, autenticado: false, erro: 'entre com seu e-mail e senha' })

    const eu = $app.findRecordById('users', e.auth.id)
    const hoje = new Date().toISOString().slice(0, 10)

    // parser tolerante: json pode voltar como array de char-codes no JSVM
    // Sempre devolve uma LISTA. Antes, um grant gravado em outro formato
    // voltava como objeto e o `for...of` abaixo derrubava a rota com
    // "object is not iterable": a pessoa entrava e ficava sem menu (04/11).
    function lista(raw) {
      var v = raw
      try {
        if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number') {
          v = JSON.parse(String.fromCharCode.apply(null, raw))
        } else if (typeof raw === 'string') {
          v = JSON.parse(raw)
        }
      } catch (err) {
        return []
      }
      if (Array.isArray(v)) return v
      if (v === null || v === undefined || typeof v === 'string') return []
      // objeto iterável (lista do Go) ou JSON em texto dentro do objeto
      try {
        const arr = []
        for (const x of v) arr.push(x)
        return arr
      } catch (errIt) {}
      try {
        const p = JSON.parse(String(v))
        if (Array.isArray(p)) return p
      } catch (errStr) {}
      return []
    }

    const colG = $app.findCollectionByNameOrId('access_grants')
    var meus = []
    try {
      meus = $app.findRecordsByFilter(
        colG,
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '-created',
        50,
        0,
      )
    } catch (errG) {
      meus = []
    }

    const pode = []
    const papeis = []
    for (const g of meus) {
      const de = String(g.get('valid_from') || '')
      const ate = String(g.get('valid_until') || '')
      if (de !== '' && de.slice(0, 10) > hoje) continue
      if (ate !== '' && ate.slice(0, 10) < hoje) continue
      const papel = String(g.get('role') || '')
      if (papel !== '' && papeis.indexOf(papel) < 0) papeis.push(papel)
      const acts = lista(g.get('actions'))
      for (const a of acts) {
        const s = String(a)
        if (pode.indexOf(s) < 0) pode.push(s)
      }
    }

    // cada módulo: QUALQUER uma das ações listadas libera (OR)
    const catalogo = [
      { para: '/painel', categoria: 'Visão geral', rotulo: 'Painel', aceita: ['read_metrics'] },
      {
        para: '/leads',
        categoria: 'Vendas',
        rotulo: 'CRM',
        aceita: ['read_leads', 'read_metrics'],
      },
      {
        para: '/gestao-leads',
        categoria: 'Vendas',
        rotulo: 'Gestão de leads',
        aceita: ['read_metrics'],
      },
      {
        para: '/esperando',
        categoria: 'Vendas',
        rotulo: 'Conversas esperando',
        aceita: ['read_conversas', 'read_leads', 'read_metrics'],
      },
      { para: '/conversas', categoria: 'Vendas', rotulo: 'Conversas', aceita: ['read_conversas'] },
      {
        para: '/criterios',
        categoria: 'Marketing',
        rotulo: 'Critérios',
        aceita: ['manage_criteria'],
      },
      { para: '/alertas', categoria: 'Marketing', rotulo: 'Alertas', aceita: ['read_alerts'] },
      {
        para: '/decisoes',
        categoria: 'Inteligência artificial',
        rotulo: 'Decisões',
        aceita: ['read_decisions'],
      },
      {
        para: '/relatorios',
        categoria: 'Inteligência artificial',
        rotulo: 'Relatórios',
        aceita: ['read_reports'],
      },
      {
        para: '/caixa',
        categoria: 'Inteligência artificial',
        rotulo: 'Caixa',
        aceita: ['read_reports'],
      },
      {
        para: '/vendas-sem-valor',
        categoria: 'Vendas',
        rotulo: 'Vendas sem valor',
        aceita: ['manage_leads', 'read_leads'],
      },
      { para: '/recontato', categoria: 'Vendas', rotulo: 'Recontato', aceita: ['read_leads'] },
      {
        para: '/precisa-acao',
        categoria: 'Vendas',
        rotulo: 'Precisa de ação',
        aceita: ['manage_access', 'read_leads'],
      },
      {
        para: '/numeros',
        categoria: 'Administração',
        rotulo: 'Números',
        aceita: ['manage_whatsapp'],
      },
      {
        para: '/atendimento',
        categoria: 'Administração',
        rotulo: 'Atendimento',
        aceita: ['manage_atendimento'],
      },
      {
        para: '/concorrentes',
        categoria: 'Marketing',
        rotulo: 'Concorrentes',
        aceita: ['read_analyses'],
      },
      { para: '/analises', categoria: 'Marketing', rotulo: 'Análises', aceita: ['read_analyses'] },
      {
        para: '/saude-canal',
        categoria: 'Marketing',
        rotulo: 'Saúde do canal',
        aceita: ['read_metrics'],
      },
      // SPEC-4-005 (23/11): checklist de UTM e pixel por rota de captura (agência só vê)
      {
        para: '/rotas-captura',
        categoria: 'Marketing',
        rotulo: 'Rotas de captura',
        aceita: ['read_metrics', 'manage_criteria'],
      },
      {
        para: '/acessos',
        categoria: 'Administração',
        rotulo: 'Acessos',
        aceita: ['manage_access'],
      },
      {
        para: '/admin',
        categoria: 'Administração',
        rotulo: 'Administração',
        aceita: ['manage_access'],
      },
    ]

    const menu = []
    for (const item of catalogo) {
      var liberado = false
      for (const acao of item.aceita) {
        if (pode.indexOf(acao) >= 0) liberado = true
      }
      if (liberado)
        menu.push({ para: item.para, rotulo: item.rotulo, categoria: item.categoria || '' })
    }

    return e.json(200, {
      ok: true,
      autenticado: true,
      v: 'sessao-v2',
      user: {
        id: e.auth.id,
        nome: String(eu.get('name') || eu.get('email') || ''),
        email: String(eu.get('email') || ''),
      },
      papeis: papeis,
      pode: pode,
      menu: menu,
      provisoria: (function () {
        try {
          return eu.validatePassword('Haisan@2026')
        } catch (errP) {
          return false
        }
      })(),
    })
  },
  $apis.requireAuth(),
)
