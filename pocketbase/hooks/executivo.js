/// <reference path="../pb_data/types.d.ts" />
/**
 * Primeira tela do José — indicadores do negócio (SPEC-5-002, 24/11). SÓ LEITURA.
 *
 * GET /backend/v1/executivo/resumo?periodo=quinzena|mes
 *   Quem pode: escopo `*` (dono) ou cargo `management`/`gestao`. Os demais
 *   cargos (vendedor, agência, leitor) recebem 403. Empresa ativa pelo
 *   `X-Empresa`, no mesmo padrão das outras rotas (só o dono troca de empresa).
 *   Período: última quinzena fechada (1–15 ou 16–fim do mês, dia de Brasília)
 *   × a quinzena anterior; `mes` = último mês fechado × o anterior.
 *   Cinco indicadores, cada um com {atual, anterior, variacao}:
 *     1. investimento  = soma de `gasto` em `metricas_diarias` da empresa, só
 *        pago (natureza diferente de `organico`, a mesma regra do painel de
 *        marketing), por `data` dentro do período; `cobertura` = dias com dado
 *        por fonte (Meta/Google) e o texto "dados parciais: Google 12 de 15 dias";
 *     2. leads         = leads novos em `crm_leads` (data_lead, ou created quando
 *        vazia) da empresa, sem os marcados como "não é cliente". O cartão diz
 *        "Leads que chegaram" até a Haisan escrever o critério de lead
 *        qualificado (CL-004);
 *     3. custo_por_lead = investimento ÷ leads (sem leads → "sem leads no período");
 *     4. vendas        = leads que entraram em `venda_realizada` no período (data
 *        do evento em `crm_lead_events`: status → venda_realizada / fechado, ou
 *        conversão registrada) — quantidade e soma de `valor` do lead;
 *     5. retorno       = soma das vendas ÷ investimento (nota fixa: comparação
 *        geral, não é atribuição por anúncio).
 *   Variação em % (investimento, leads, custo, retorno, valor das vendas) e em
 *   número absoluto (quantidade de vendas). Valores em reais arredondados a
 *   centavos, retorno a 2 casas, variação a 1 casa (calculada dos valores
 *   arredondados).
 *   Conta fixture (e-mail com `.fixture.`) lê os leads/eventos `fixture=true`;
 *   conta real lê `fixture=false` (mesmo padrão do CRM). Conta fixture pode
 *   passar `ref=AAAA-MM-DD` (data de referência) para a prova com dados
 *   conhecidos; para as demais contas o parâmetro é ignorado.
 *
 *   Conferência com o painel (CA-5-06): só a conta gestao.fixture.fechamento,
 *   com `conferencia=painel`, roda ESTE MESMO cálculo de investimento para a
 *   empresa Haisan no último mês fechado e o total pago que o painel de
 *   marketing mostra para o mesmo mês (a mesma leitura de /backend/v1/metricas:
 *   empresa, `-data`, 500 linhas; soma de gasto com natureza ≠ organico no mês).
 *   Devolve SÓ os dois totais e se são iguais — nenhum lead, venda ou linha.
 * JSVM: lógica inline no callback; sort vazio nas buscas paginadas.
 */
routerAdd(
  'GET',
  '/backend/v1/executivo/resumo',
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
      } else {
        const esW = $app.findRecordsByFilter('empresas', 'ativa=true', '', 1, 0)
        if (esW.length > 0) empresaAtiva = esW[0].id
      }
    } catch (eEmpW) {}
    const email = String(e.auth.getString('email') || '').toLowerCase()
    // 13/11 (vazamento Gol 7): só o dono troca de empresa pelo header
    try {
      const donoD = email === 'anezia@haisan.com.br' || email.indexOf('josth') >= 0
      if (!donoD && empresaAtiva !== '' && empGrantW.indexOf(empresaAtiva) < 0) {
        return e.json(403, { ok: false, erro: 'sem acesso a esta empresa' })
      }
    } catch (eDn) {}
    if (empresaAtiva === '') {
      return e.json(403, { ok: false, erro: 'sem empresa definida para este acesso' })
    }

    // ---------- permissão: escopo `*` (dono) ou cargo de gestão ----------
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
    const hojeUtc = new Date().toISOString().slice(0, 10)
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
      if (
        (deP !== '' && deP.slice(0, 10) > hojeUtc) ||
        (ateP !== '' && ateP.slice(0, 10) < hojeUtc)
      )
        continue
      const scP = lerJ(gP.get('scope_accounts')),
        papelP = String(gP.get('role') || '')
      if (
        papelP === 'management' ||
        papelP === 'gestao' ||
        (Array.isArray(scP) && scP.indexOf('*') >= 0)
      )
        pode = true
    }
    if (!pode) {
      return e.json(403, {
        ok: false,
        erro: 'a visão executiva é só para o dono (escopo *) ou a gestão',
      })
    }

    const app = $app
    const q = e.request.url.query()
    const ehFixture = email.indexOf('.fixture.') >= 0
    const conferencia =
      String(q.get('conferencia') || '') === 'painel' &&
      email === 'gestao.fixture.fechamento@haisan.com.br'
    var tipo = String(q.get('periodo') || 'quinzena')
    if (tipo !== 'quinzena' && tipo !== 'mes') {
      return e.json(422, {
        ok: false,
        erro: 'entrada inválida',
        campos: { periodo: 'use quinzena ou mes' },
      })
    }
    var emp = String(empresaAtiva).replace(/'/g, '')
    if (conferencia) {
      // CA-5-06: só leitura, só totais. Mesmo cálculo abaixo, empresa Haisan.
      tipo = 'mes'
      try {
        const hs = app.findRecordsByFilter('empresas', "apelido='Haisan'", '', 1, 0)
        emp = hs.length > 0 ? hs[0].id : ''
      } catch (eH) {
        emp = ''
      }
      if (emp === '') return e.json(404, { ok: false, erro: 'empresa Haisan não encontrada' })
    }

    // ---------- períodos (dia de Brasília) ----------
    var hoje = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10)
    const ref = String(q.get('ref') || '')
    if (ehFixture && !conferencia && /^\d{4}-\d{2}-\d{2}$/.test(ref)) hoje = ref
    const p2 = (n) => (n < 10 ? '0' : '') + n
    const ultimoDia = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate() // m = 1..12
    const mesAntes = (a, m) => (m === 1 ? [a - 1, 12] : [a, m - 1])
    const ano = Number(hoje.slice(0, 4)),
      mes = Number(hoje.slice(5, 7)),
      dia = Number(hoje.slice(8, 10))
    const per = (a, m, d1, d2) => ({
      inicio: a + '-' + p2(m) + '-' + p2(d1),
      fim: a + '-' + p2(m) + '-' + p2(d2),
      dias: d2 - d1 + 1,
    })
    var atual, anterior
    if (tipo === 'mes') {
      const ma = mesAntes(ano, mes)
      const mb = mesAntes(ma[0], ma[1])
      atual = per(ma[0], ma[1], 1, ultimoDia(ma[0], ma[1]))
      anterior = per(mb[0], mb[1], 1, ultimoDia(mb[0], mb[1]))
    } else if (dia >= 16) {
      const ma = mesAntes(ano, mes)
      atual = per(ano, mes, 1, 15)
      anterior = per(ma[0], ma[1], 16, ultimoDia(ma[0], ma[1]))
    } else {
      const ma = mesAntes(ano, mes)
      atual = per(ma[0], ma[1], 16, ultimoDia(ma[0], ma[1]))
      anterior = per(ma[0], ma[1], 1, 15)
    }
    const deTs = anterior.inicio + ' 00:00:00.000Z'
    const ateTs = atual.fim + ' 23:59:59.999Z'
    const qual = (d) =>
      d >= atual.inicio && d <= atual.fim
        ? 'atual'
        : d >= anterior.inicio && d <= anterior.fim
          ? 'anterior'
          : ''
    const r2 = (n) => Math.round(n * 100) / 100
    const pct = (a, b) =>
      a === null || b === null || b === 0 ? null : Math.round(((a - b) / b) * 1000) / 10
    const lerTudo = (col, filtro) => {
      const out = []
      for (var pg = 0; pg < 20; pg++) {
        var lote = []
        try {
          lote = app.findRecordsByFilter(col, filtro, '', 500, pg * 500)
        } catch (eL) {
          lote = []
        }
        for (const x of lote) out.push(x)
        if (lote.length < 500) break
      }
      return out
    }

    // ---------- 1. investimento (metricas_diarias, só pago) ----------
    const inv = { atual: null, anterior: null }
    const diasFonte = { atual: {}, anterior: {} }
    const fontesVistas = []
    for (const m of lerTudo(
      'metricas_diarias',
      "empresa='" + emp + "' && data >= '" + deTs + "' && data <= '" + ateTs + "'",
    )) {
      if (String(m.get('natureza') || '') === 'organico') continue
      const d = String(m.get('data') || '').slice(0, 10)
      const k = qual(d)
      if (k === '') continue
      const canal = String(m.get('canal') || '')
      if (fontesVistas.indexOf(canal) < 0) fontesVistas.push(canal)
      if (!diasFonte[k][canal]) diasFonte[k][canal] = {}
      diasFonte[k][canal][d] = true
      const g = Number(m.get('gasto'))
      if (m.get('gasto') === null || m.get('gasto') === undefined || !isFinite(g)) continue
      inv[k] = (inv[k] === null ? 0 : inv[k]) + g
    }
    const invA = inv.atual === null ? null : r2(inv.atual)
    const invB = inv.anterior === null ? null : r2(inv.anterior)

    if (conferencia) {
      // total pago do painel de marketing no mesmo mês: a mesma leitura da rota
      // /backend/v1/metricas (empresa, '-data', 500 linhas) e a mesma soma do
      // painel (natureza ≠ organico, data dentro do mês)
      var painel = null
      var linhasPainel = 0
      var maisAntiga = ''
      try {
        const regsP = app.findRecordsByFilter(
          app.findCollectionByNameOrId('metricas_diarias'),
          "empresa='" + emp + "'",
          '-data',
          500,
          0,
        )
        linhasPainel = regsP.length
        for (const rp of regsP) {
          const dP = String(rp.get('data') || '').slice(0, 10)
          if (maisAntiga === '' || dP < maisAntiga) maisAntiga = dP
          if (dP < atual.inicio || dP > atual.fim) continue
          if (String(rp.get('natureza') || '') === 'organico') continue
          const gP = Number(rp.get('gasto'))
          if (rp.get('gasto') === null || rp.get('gasto') === undefined || !isFinite(gP)) continue
          painel = (painel === null ? 0 : painel) + gP
        }
      } catch (eP) {}
      const painelR = painel === null ? null : r2(painel)
      return e.json(200, {
        ok: true,
        conferencia: {
          empresa: 'Haisan',
          periodo: { inicio: atual.inicio, fim: atual.fim },
          investimento_bloco: invA,
          total_pago_painel: painelR,
          iguais: invA === painelR,
          // o painel lê as 500 linhas mais recentes; se a mais antiga lida é
          // posterior ao início do mês, o painel não enxerga o mês inteiro
          painel_cobre_o_mes:
            linhasPainel < 500 || (maisAntiga !== '' && maisAntiga <= atual.inicio),
        },
      })
    }

    const nomeFonte = (c) => (c === 'meta_ads' ? 'Meta' : c === 'google_ads' ? 'Google' : c)
    const cob = (k, p) => {
      const lista = []
      for (const c of fontesVistas) {
        const n = diasFonte[k][c] ? Object.keys(diasFonte[k][c]).length : 0
        lista.push({ fonte: nomeFonte(c), canal: c, dias: n, de: p.dias })
      }
      lista.sort((x, y) => (x.fonte < y.fonte ? -1 : x.fonte > y.fonte ? 1 : 0))
      const falta = lista.filter((x) => x.dias < x.de)
      return {
        fontes: lista,
        parcial: falta.length > 0,
        texto:
          falta.length > 0
            ? 'dados parciais: ' +
              falta.map((x) => x.fonte + ' ' + x.dias + ' de ' + x.de + ' dias').join(', ')
            : null,
      }
    }

    // ---------- 2. leads que chegaram ----------
    const fx = ehFixture ? 'true' : 'false'
    const leads = { atual: 0, anterior: 0 }
    for (const l of lerTudo(
      'crm_leads',
      'fixture=' +
        fx +
        " && empresa='" +
        emp +
        "' && ((data_lead >= '" +
        deTs +
        "' && data_lead <= '" +
        ateTs +
        "') || (data_lead = '' && created >= '" +
        deTs +
        "' && created <= '" +
        ateTs +
        "'))",
    )) {
      if (/^não é cliente/i.test(String(l.get('motivo_perda') || ''))) continue
      const dl = String(l.get('data_lead') || '')
      const d = (dl !== '' ? dl : String(l.get('created') || '')).slice(0, 10)
      const k = qual(d)
      if (k !== '') leads[k]++
    }

    // ---------- 4. vendas (evento de entrada em venda_realizada) ----------
    const vendaLeads = { atual: {}, anterior: {} }
    for (const ev of lerTudo(
      'crm_lead_events',
      "created >= '" +
        deTs +
        "' && created <= '" +
        ateTs +
        "' && (tipo = 'conversao' || (tipo = 'status' && (texto ~ '→ venda_realizada' || texto ~ '→ fechado')))",
    )) {
      const k = qual(String(ev.get('created') || '').slice(0, 10))
      if (k === '') continue
      vendaLeads[k][String(ev.get('lead_id') || '')] = true
    }
    const vendas = {}
    for (const k of ['atual', 'anterior']) {
      const ids = Object.keys(vendaLeads[k]).filter((x) => /^[a-z0-9]{15}$/.test(x))
      var qtd = 0,
        soma = 0,
        semValor = 0
      for (var i = 0; i < ids.length; i += 50) {
        const parte = ids.slice(i, i + 50)
        var regsV = []
        try {
          regsV = app.findRecordsByFilter(
            'crm_leads',
            '(' + parte.map((x) => "id='" + x + "'").join(' || ') + ')',
            '',
            50,
            0,
          )
        } catch (eV) {}
        for (const l of regsV) {
          if (String(l.get('empresa') || '') !== emp) continue
          if ((String(l.get('fixture')) === 'true') !== ehFixture) continue
          if (/^não é cliente/i.test(String(l.get('motivo_perda') || ''))) continue
          qtd++
          const v = Number(l.get('valor'))
          if (isFinite(v) && v > 0) soma += v
          else semValor++
        }
      }
      vendas[k] = { quantidade: qtd, valor: r2(soma), sem_valor: semValor }
    }

    // ---------- 3 e 5. custo por lead e retorno ----------
    const cplA = invA !== null && leads.atual > 0 ? r2(invA / leads.atual) : null
    const cplB = invB !== null && leads.anterior > 0 ? r2(invB / leads.anterior) : null
    const retA =
      invA !== null && invA > 0 && vendas.atual.quantidade > 0
        ? r2(vendas.atual.valor / invA)
        : null
    const retB =
      invB !== null && invB > 0 && vendas.anterior.quantidade > 0
        ? r2(vendas.anterior.valor / invB)
        : null

    return e.json(200, {
      ok: true,
      periodo: { tipo: tipo, atual: atual, anterior: anterior, referencia: hoje },
      indicadores: {
        investimento: {
          rotulo: 'Investimento',
          atual: invA,
          anterior: invB,
          variacao: pct(invA, invB),
          sem_dado: invA === null,
          cobertura: { atual: cob('atual', atual), anterior: cob('anterior', anterior) },
        },
        leads: {
          rotulo: 'Leads que chegaram',
          nota: 'lead qualificado entra aqui quando a Haisan definir o critério (CL-004)',
          atual: leads.atual,
          anterior: leads.anterior,
          variacao: pct(leads.atual, leads.anterior),
        },
        custo_por_lead: {
          rotulo: 'Custo por lead',
          atual: cplA,
          anterior: cplB,
          variacao: pct(cplA, cplB),
          texto: leads.atual === 0 ? 'sem leads no período' : null,
        },
        vendas: {
          rotulo: 'Vendas',
          atual: vendas.atual,
          anterior: vendas.anterior,
          variacao: {
            quantidade: vendas.atual.quantidade - vendas.anterior.quantidade,
            valor: pct(vendas.atual.valor, vendas.anterior.valor),
          },
          texto: vendas.atual.quantidade === 0 ? 'nenhuma venda registrada' : null,
        },
        retorno: {
          rotulo: 'Retorno',
          atual: retA,
          anterior: retB,
          variacao: pct(retA, retB),
          nota: 'comparação geral, não é atribuição por anúncio',
        },
      },
    })
  },
  $apis.requireAuth(),
)
