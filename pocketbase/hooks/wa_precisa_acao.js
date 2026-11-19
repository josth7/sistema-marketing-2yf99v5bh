/// <reference path="../pb_data/types.d.ts" />
/**
 * PRECISA DE AÇÃO — CA-3-69 / RN-134 (SPEC-3-009, 05/11).
 *
 * **A regra:** cliente do vendedor X fica com X. Quando X sai da empresa, os
 * leads dele NÃO vão para o rodízio — ficam esperando a **gestão decidir**
 * para quem vão. Trocar cliente de mãos sem ninguém olhar é o que a SPEC
 * proíbe.
 *
 * Rotas (todas exigem `manage_access` ou escopo `*`):
 *   GET  /backend/v1/gestao/precisa-acao        → fila, com totais por motivo
 *   POST /backend/v1/gestao/passar-carteira     → {de, para} move em bloco,
 *                                                 um evento por lead
 *
 * JSVM: helpers INLINE.
 */

// ==================== LISTAR ====================
routerAdd(
  'GET',
  '/backend/v1/gestao/precisa-acao',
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
    var pode = false
    try {
      const meus = app.findRecordsByFilter(
        app.findCollectionByNameOrId('access_grants'),
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '-created',
        60,
        0,
      )
      for (const g of meus) {
        const de = String(g.get('valid_from') || '')
        const ate = String(g.get('valid_until') || '')
        if (de !== '' && de.slice(0, 10) > hoje) continue
        if (ate !== '' && ate.slice(0, 10) < hoje) continue
        const a = lerL(g.get('actions'))
        const sc = lerL(g.get('scope_accounts'))
        if (a.indexOf('manage_access') >= 0) pode = true
        if (Array.isArray(sc) && sc.indexOf('*') >= 0) pode = true
      }
    } catch (e0) {}
    if (!pode) return e.json(403, { ok: false, erro: 'só a gestão' })

    const out = { ok: true, total: 0, por_dono: {}, por_motivo: {}, itens: [] }

    var fila = []
    try {
      fila = app.findRecordsByFilter(
        app.findCollectionByNameOrId('precisa_acao'),
        'resolvido=false && fixture=false' +
          (empresaAtiva !== '' ? " && empresa='" + empresaAtiva + "'" : ''),
        '',
        4000,
        0,
      )
    } catch (e1) {
      out.ok = false
      out.erro = 'fila: ' + String(e1).slice(0, 150)
      return e.json(200, out)
    }

    const colL = app.findCollectionByNameOrId('crm_leads')
    const colU = app.findCollectionByNameOrId('users')
    var nomesU = {}
    try {
      for (const u of app.findRecordsByFilter(colU, '', '', 400, 0)) {
        nomesU[u.id] = String(u.get('name') || u.get('email') || '')
      }
    } catch (e2) {}

    for (const f of fila) {
      const leadId = String(f.get('lead') || '')
      var lead = null
      try {
        lead = app.findRecordById(colL, leadId)
      } catch (e3) {}
      const de = String(f.get('dono_anterior') || '')
      const nomeDe = String(f.get('dono_anterior_nome') || '') || nomesU[de] || de
      const motivo = String(f.get('motivo') || '')
      out.por_dono[nomeDe] = (out.por_dono[nomeDe] || 0) + 1
      out.por_motivo[motivo] = (out.por_motivo[motivo] || 0) + 1
      out.itens.push({
        id: f.id,
        lead: leadId,
        nome: lead ? String(lead.get('nome') || '') : '(lead apagado)',
        telefone: lead ? String(lead.get('telefone') || '') : '',
        status: lead ? String(lead.get('status') || '') : '',
        dono_anterior: de,
        dono_anterior_nome: nomeDe,
        motivo: motivo,
        criado: String(f.get('created') || '').slice(0, 16),
      })
    }

    out.total = out.itens.length
    return e.json(200, out)
  },
  $apis.requireAuth(),
)

// ==================== PASSAR A CARTEIRA EM BLOCO ====================
routerAdd(
  'POST',
  '/backend/v1/gestao/passar-carteira',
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
    const agoraISO = new Date().toISOString()

    var pode = false
    try {
      const meus = app.findRecordsByFilter(
        app.findCollectionByNameOrId('access_grants'),
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '-created',
        60,
        0,
      )
      for (const g of meus) {
        const de = String(g.get('valid_from') || '')
        const ate = String(g.get('valid_until') || '')
        if (de !== '' && de.slice(0, 10) > hoje) continue
        if (ate !== '' && ate.slice(0, 10) < hoje) continue
        const a = lerA(g.get('actions'))
        const sc = lerA(g.get('scope_accounts'))
        if (a.indexOf('manage_access') >= 0) pode = true
        if (Array.isArray(sc) && sc.indexOf('*') >= 0) pode = true
      }
    } catch (e0) {}
    if (!pode) return e.json(403, { ok: false, erro: 'só a gestão' })

    var body = {}
    try {
      body = e.requestInfo().body || {}
    } catch (eB) {}
    const de = String(body.de || '')
    const para = String(body.para || '')
    // 19/11: `de` vazio = grupo "(sem dono)" da fila — antes devolvia 422 e o
    // grupo não movia nada. Agora move os leads desses itens da fila.
    const semDono = de === ''
    if (para === '') {
      return e.json(422, { ok: false, erro: 'informe {de, para}' })
    }
    if (de === para) {
      return e.json(422, { ok: false, erro: 'origem e destino são a mesma pessoa' })
    }

    // destino tem de existir e ter acesso
    var nomePara = ''
    try {
      const u = app.findRecordById('users', para)
      nomePara = String(u.get('name') || u.get('email') || '')
    } catch (e1) {
      return e.json(404, { ok: false, erro: 'destino não encontrado' })
    }

    // ---------- leads do dono que saiu ----------
    // 19/11 (RESTRITO): só leads EM ABERTO e só da empresa escolhida. Antes
    // movia também venda fechada, descartado e lead da outra empresa.
    const FECHADOS = ['venda_realizada', 'finalizado', 'descartado']
    const empF = String(empresaAtiva || '').replace(/'/g, '')
    const colPA = app.findCollectionByNameOrId('precisa_acao')
    var leads = []
    try {
      if (semDono) {
        const itensSD = app.findRecordsByFilter(
          colPA,
          "resolvido=false && fixture=false && dono_anterior=''" +
            (empF !== '' ? " && empresa='" + empF + "'" : ''),
          '',
          4000,
          0,
        )
        const vistos = {}
        for (const it of itensSD) {
          const lid = String(it.get('lead') || '')
          if (lid === '' || vistos[lid]) continue
          vistos[lid] = true
          try {
            leads.push(app.findRecordById('crm_leads', lid))
          } catch (eLd) {}
        }
      } else {
        leads = app.findRecordsByFilter(
          app.findCollectionByNameOrId('crm_leads'),
          "owner_id='" +
            de.replace(/'/g, '') +
            "' && fixture=false" +
            (empF !== '' ? " && empresa='" + empF + "'" : ''),
          '',
          4000,
          0,
        )
      }
    } catch (e2) {
      return e.json(500, { ok: false, erro: 'não consegui listar os leads' })
    }

    const colEv = app.findCollectionByNameOrId('crm_lead_events')
    var movidos = 0
    var eventos = 0
    var ignoradosFechados = 0

    for (const l of leads) {
      if (FECHADOS.indexOf(String(l.get('status') || '')) >= 0) {
        ignoradosFechados++
        continue
      }
      if (empF !== '' && String(l.get('empresa') || '') !== empF) continue
      try {
        l.set('owner_id', para)
        l.set('vendedor_nome', nomePara)
        app.save(l)
        movidos++
        // UM evento por lead, como a SPEC pede
        try {
          const ev = new Record(colEv)
          ev.set('lead_id', l.id)
          ev.set('tipo', 'status')
          ev.set(
            'texto',
            'Carteira passada de ' +
              (semDono ? '(sem dono)' : de.slice(0, 8)) +
              ' para ' +
              nomePara +
              ' pela gestão em ' +
              hoje,
          )
          ev.set('user_id', e.auth.id)
          ev.set('fixture', false)
          app.save(ev)
          eventos++
        } catch (eEv) {}
        // resolve o item da fila
        try {
          const itens = app.findRecordsByFilter(
            colPA,
            "lead='" + l.id + "' && resolvido=false",
            '',
            5,
            0,
          )
          for (const it of itens) {
            it.set('resolvido', true)
            it.set('resolvido_em', agoraISO)
            it.set('resolvido_por', e.auth.id)
            it.set('resolvido_para', para)
            app.save(it)
          }
        } catch (ePA) {}
      } catch (e3) {}
    }

    // auditoria da ação em bloco
    try {
      const colA = app.findCollectionByNameOrId('access_audit')
      const a = new Record(colA)
      a.set('at', agoraISO)
      a.set('actor', e.auth.id)
      a.set('acao', 'carteira_passada')
      a.set('alvo', de)
      a.set('detalhe', 'para=' + nomePara + ' leads=' + movidos + ' eventos=' + eventos)
      app.save(a)
    } catch (e4) {}

    return e.json(200, {
      ok: true,
      de: de,
      para: para,
      para_nome: nomePara,
      leads_movidos: movidos,
      eventos: eventos,
      fechados_mantidos: ignoradosFechados,
    })
  },
  $apis.requireAuth(),
)
