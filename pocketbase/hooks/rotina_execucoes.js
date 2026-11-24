/// <reference path="../pb_data/types.d.ts" />
/**
 * Rotina quinzenal — execuções, contador e veredito (SPEC-4-008 e SPEC-5-001, 24/11).
 *
 * GET  /backend/v1/rotina/execucoes  (read_analyses, empresa ativa)
 *   - `itens`: as últimas 12 execuções (análise da quinzena, relatório quinzenal,
 *     parecer de concorrentes) com quinzena, quando rodou, resultado e motivo;
 *   - `contador`: ciclos seguidos sem intervenção. Ciclo = quinzena fechada com
 *     `analise_quinzenal` ok E `relatorio_quinzenal` ok e nenhuma linha daquele
 *     período com `manual=true`. Quinzena com falha, sem uma das duas ou com
 *     intervenção zera o contador (o motivo vem junto). Quinzena ainda dentro das
 *     48 h e sem falha fica "em aberto" (não soma nem zera). Parecer de
 *     concorrentes não entra na conta;
 *   - `meta` e `baseline` do LOOP-01. Baseline = quinzenas fechadas de 01/10 até
 *     a publicação da SPEC-4-008 (fim < 2026-11-24) com análise da IA registrada
 *     ÷ quinzenas fechadas no mesmo intervalo. Janela fixa: o número não muda com
 *     as quinzenas novas. Calculado do dado (só leitura), nunca digitado;
 *   - `vereditos`: os últimos vereditos do LOOP-01 desta empresa.
 * POST /backend/v1/rotina/veredito  { veredito: aprovado|ajustar|reprovado, comentario }
 *   Exige `review_ai_summary` (ou cargo de gestão, padrão SPEC-4-003). Grava em
 *   `loop_vereditos` com quem deu e quando. Agência (só leitura) recebe 403.
 * Nada aqui grava execução: quem grava são o cron e o canal (analises_*.js,
 * relatorio_quinzenal.js, concorrentes_pareceres.js).
 */

routerAdd(
  'GET',
  '/backend/v1/rotina/execucoes',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    // ---------- empresa ativa (CA-3-88) ----------
    var empresaAtiva = ''
    var empGrantW = []
    try {
      var pedidaW = String(e.request.header.get('X-Empresa') || '')
      var gsW = $app.findRecordsByFilter(
        'access_grants',
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )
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
    // 13/11 (vazamento Gol 7): só o dono troca de empresa pelo header
    try {
      const emD = String(e.auth.getString('email') || '').toLowerCase()
      const donoD = emD === 'anezia@haisan.com.br' || emD.indexOf('josth') >= 0
      if (!donoD && empresaAtiva !== '' && empGrantW.indexOf(empresaAtiva) < 0) {
        return e.json(403, { ok: false, erro: 'sem acesso a esta empresa' })
      }
    } catch (eDn) {}
    if (empresaAtiva === '') {
      return e.json(403, { ok: false, erro: 'sem empresa definida para este acesso' })
    }
    // ---------- permissão: read_analyses ----------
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
    var podeLer = false
    var podeVeredito = false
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
      ) {
        podeLer = true
        podeVeredito = true
      }
      if (Array.isArray(aP) && aP.indexOf('read_analyses') >= 0) podeLer = true
      if (Array.isArray(aP) && aP.indexOf('review_ai_summary') >= 0) podeVeredito = true
    }
    if (!podeLer) return e.json(403, { ok: false, erro: 'sem permissão de read_analyses' })

    const app = $app
    const emp = String(empresaAtiva).replace(/'/g, '')
    var idHaisan = ''
    try {
      const hs = app.findRecordsByFilter('empresas', "apelido='Haisan'", '', 1, 0)
      if (hs.length > 0) idHaisan = hs[0].id
    } catch (eH) {}
    const ehFixture =
      String(e.auth.getString('email') || '')
        .toLowerCase()
        .indexOf('.fixture.') >= 0

    // ---------- execuções da empresa ----------
    var regs = []
    try {
      regs = app.findRecordsByFilter('rotina_execucoes', "empresa='" + emp + "'", '', 500, 0)
    } catch (eR) {}
    const linhas = []
    for (const r of regs) {
      linhas.push({
        id: r.id,
        rotina: String(r.get('rotina') || ''),
        periodo_inicio: String(r.get('periodo_inicio') || ''),
        periodo_fim: String(r.get('periodo_fim') || ''),
        evento_id: String(r.get('evento_id') || ''),
        criado_em: String(r.get('criado_em') || ''),
        iniciou_em: String(r.get('iniciou_em') || ''),
        terminou_em: String(r.get('terminou_em') || ''),
        resultado: String(r.get('resultado') || ''),
        motivo: String(r.get('motivo') || ''),
        analise_id: String(r.get('analise_id') || ''),
        manual: r.get('manual') === true,
        fixture: r.get('fixture') === true,
        tentativas: Number(r.get('tentativas') || 0),
        created: String(r.get('created') || ''),
      })
    }
    linhas.sort((a, b) => (a.created < b.created ? 1 : a.created > b.created ? -1 : 0))

    // ---------- contador de ciclos seguidos sem intervenção (SPEC-5-001) ----------
    const INICIO_CONTAGEM = '2026-11-16'
    const hojeRef = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const ultimoDia = (ano, mes) =>
      new Date(Date.UTC(ano, mes, 1) - 86400000).toISOString().slice(0, 10)
    const periodos = {}
    for (const l of linhas) {
      if (l.rotina !== 'analise_quinzenal' && l.rotina !== 'relatorio_quinzenal') continue
      if (!l.periodo_inicio || !l.periodo_fim) continue
      periodos[l.periodo_inicio + '|' + l.periodo_fim] = true
    }
    if (!ehFixture) {
      // quinzenas reais fechadas desde o início da contagem (sem linha = não rodou)
      var cur = INICIO_CONTAGEM
      for (let i = 0; i < 60; i++) {
        const ano = Number(cur.slice(0, 4))
        const mes = Number(cur.slice(5, 7))
        const dia = Number(cur.slice(8, 10))
        const fimP = dia === 1 ? cur.slice(0, 7) + '-15' : ultimoDia(ano, mes)
        if (fimP >= hojeRef) break
        periodos[cur + '|' + fimP] = true
        if (dia === 1) cur = cur.slice(0, 7) + '-16'
        else {
          const a2 = mes === 12 ? ano + 1 : ano
          const m2 = mes === 12 ? 1 : mes + 1
          cur = a2 + '-' + (m2 < 10 ? '0' : '') + m2 + '-01'
        }
      }
    }
    const chaves = Object.keys(periodos).sort()
    var ciclos = 0
    var sequencia = []
    var zerou = null
    const emAberto = []
    for (const k of chaves) {
      const ini = k.split('|')[0]
      const fim = k.split('|')[1]
      const doP = linhas.filter((l) => l.periodo_inicio === ini && l.periodo_fim === fim)
      const an = doP.filter((l) => l.rotina === 'analise_quinzenal')
      const re = doP.filter((l) => l.rotina === 'relatorio_quinzenal')
      const manual = doP.filter(
        (l) => (l.rotina === 'analise_quinzenal' || l.rotina === 'relatorio_quinzenal') && l.manual,
      )
      const anOk = an.filter((l) => l.resultado === 'ok')
      const reOk = re.filter((l) => l.resultado === 'ok')
      const algumaFalha = an.concat(re).some((l) => l.resultado === 'falhou')
      // prazo: 48 h depois do fim da quinzena (fim do dia no horário de Brasília)
      const prazo = new Date(fim + 'T03:00:00Z').getTime() + 86400000 + 48 * 3600 * 1000
      var motivo = ''
      if (manual.length > 0) {
        motivo =
          'intervenção manual (' +
          manual
            .map((l) => (l.rotina === 'analise_quinzenal' ? 'análise' : 'relatório'))
            .join(', ') +
          ')'
      } else if (anOk.length > 0 && reOk.length > 0) {
        ciclos++
        sequencia.push({
          inicio: ini,
          fim: fim,
          analise_id: anOk[0].analise_id,
          relatorio_id: reOk[0].analise_id,
        })
        continue
      } else if (!algumaFalha && Date.now() < prazo) {
        emAberto.push({ inicio: ini, fim: fim })
        continue
      } else {
        const anF = an.filter((l) => l.resultado === 'falhou')
        const reF = re.filter((l) => l.resultado === 'falhou')
        if (anOk.length === 0)
          motivo =
            anF.length > 0
              ? 'análise falhou: ' + (anF[0].motivo || 'sem motivo')
              : 'sem análise registrada'
        else
          motivo =
            reF.length > 0
              ? 'relatório falhou: ' + (reF[0].motivo || 'sem motivo')
              : 'sem relatório registrado'
      }
      ciclos = 0
      sequencia = []
      zerou = { inicio: ini, fim: fim, motivo: motivo }
    }

    // ---------- baseline do LOOP-01 (só leitura, janela fixa) ----------
    const BASE_DE = '2026-10-01'
    const BASE_ATE = '2026-11-24'
    const quinzenas = []
    var cB = BASE_DE
    for (let i = 0; i < 24; i++) {
      const ano = Number(cB.slice(0, 4))
      const mes = Number(cB.slice(5, 7))
      const dia = Number(cB.slice(8, 10))
      const fimB = dia === 1 ? cB.slice(0, 7) + '-15' : ultimoDia(ano, mes)
      if (fimB >= BASE_ATE || fimB >= hojeRef) break
      quinzenas.push({ inicio: cB, fim: fimB })
      if (dia === 1) cB = cB.slice(0, 7) + '-16'
      else {
        const a2 = mes === 12 ? ano + 1 : ano
        const m2 = mes === 12 ? 1 : mes + 1
        cB = a2 + '-' + (m2 < 10 ? '0' : '') + m2 + '-01'
      }
    }
    const filtroEmpA =
      emp === idHaisan && idHaisan !== ''
        ? "(empresa='" + emp + "' || empresa='')"
        : "empresa='" + emp + "'"
    var comAnalise = 0
    const detalhe = []
    for (const q of quinzenas) {
      var tipos = []
      try {
        const as = app.findRecordsByFilter(
          'analyses',
          "period_start='" +
            q.inicio +
            "' && period_end='" +
            q.fim +
            "' && fixture=" +
            (ehFixture ? 'true' : 'false') +
            ' && ' +
            filtroEmpA,
          '',
          50,
          0,
        )
        for (const a of as) {
          const t = String(a.get('tipo') || '')
          if (t === 'parecer_concorrentes') continue
          if (tipos.indexOf(t) < 0) tipos.push(t)
        }
      } catch (eA) {}
      if (tipos.length > 0) comAnalise++
      detalhe.push({ inicio: q.inicio, fim: q.fim, com_analise: tipos.length > 0, tipos: tipos })
    }
    const baseline = {
      janela: { de: BASE_DE, ate_antes_de: BASE_ATE },
      quinzenas: quinzenas.length,
      com_analise: comAnalise,
      valor_pct: quinzenas.length > 0 ? Math.round((comAnalise / quinzenas.length) * 100) : null,
      detalhe: detalhe,
    }

    // ---------- vereditos ----------
    const vereditos = []
    try {
      const vs = app.findRecordsByFilter(
        'loop_vereditos',
        "empresa='" + emp + "' && loop='LOOP-01'",
        '',
        100,
        0,
      )
      for (const v of vs) {
        vereditos.push({
          id: v.id,
          veredito: String(v.get('veredito') || ''),
          comentario: String(v.get('comentario') || ''),
          por: String(v.get('por') || ''),
          por_nome: String(v.get('por_nome') || ''),
          em: String(v.get('em') || ''),
        })
      }
    } catch (eV) {}
    vereditos.sort((a, b) => (a.em < b.em ? 1 : a.em > b.em ? -1 : 0))

    return e.json(200, {
      ok: true,
      itens: linhas.slice(0, 12),
      total: linhas.length,
      contador: {
        ciclos: ciclos,
        provado: ciclos >= 2,
        periodos: sequencia,
        zerou: zerou,
        em_aberto: emAberto,
        inicio_contagem: INICIO_CONTAGEM,
      },
      meta: {
        loop: 'LOOP-01',
        texto: '100% das quinzenas fechadas com análise da IA registrada em até 48 h',
        alvo_pct: 100,
      },
      baseline: baseline,
      vereditos: vereditos.slice(0, 5),
      pode_veredito: podeVeredito,
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/rotina/veredito',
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
    // ---------- permissão: review_ai_summary (padrão SPEC-4-003) ----------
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
    var pode = false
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
        pode = true
      if (Array.isArray(aP) && aP.indexOf('review_ai_summary') >= 0) pode = true
    }
    if (!pode) {
      return e.json(403, {
        ok: false,
        erro: 'sem permissão para registrar o veredito (review_ai_summary)',
      })
    }
    const body = e.requestInfo().body || {}
    const veredito = String(body.veredito || '').trim()
    const comentario = String(body.comentario || '').trim()
    const campos = {}
    if (['aprovado', 'ajustar', 'reprovado'].indexOf(veredito) < 0)
      campos.veredito = 'aprovado, ajustar ou reprovado'
    if (comentario.length > 2000) campos.comentario = 'máx. 2000 caracteres'
    if (Object.keys(campos).length > 0) {
      return e.json(422, { ok: false, erro: 'entrada inválida', campos: campos })
    }
    var nome = ''
    try {
      nome = String(e.auth.getString('name') || '')
    } catch (eN) {}
    const agora = new Date().toISOString()
    const v = new Record($app.findCollectionByNameOrId('loop_vereditos'))
    v.set('loop', 'LOOP-01')
    v.set('veredito', veredito)
    v.set('comentario', comentario)
    v.set('por', e.auth.id)
    v.set('por_nome', nome.slice(0, 120))
    v.set('em', agora)
    v.set('empresa', empresaAtiva)
    v.set(
      'fixture',
      String(e.auth.getString('email') || '')
        .toLowerCase()
        .indexOf('.fixture.') >= 0,
    )
    $app.save(v)
    return e.json(201, { ok: true, id: v.id, veredito: veredito, em: agora, por: e.auth.id })
  },
  $apis.requireAuth(),
)
