/// <reference path="../pb_data/types.d.ts" />
/**
 * Fixtures da visão executiva (SPEC-5-002, 24/11). Só a conta
 * gestao.fixture.fechamento; só a empresa TESTE; só datas de 2025 (longe das
 * rotinas que leem os últimos dias). Nada é enviado para fora.
 *
 * POST /backend/v1/fixtures/elenco/executivo/semear
 *   { metricas: [{canal, natureza, data, gasto}],
 *     leads:    [{data_lead, nao_cliente?, venda?: {valor, em}}] }
 *   Cria métricas (origem `fixture_5002`), leads `fixture=true`
 *   (origem_import `prova_5002`) e, para cada venda, o evento de status
 *   "→ venda_realizada" com a data `em` (dedupe_key `prova_5002`).
 * POST /backend/v1/fixtures/elenco/executivo/limpar  → apaga só o que tem essas marcas.
 * GET  /backend/v1/fixtures/elenco/executivo/estado  → contagens (marcas e outros dados
 *   da TESTE em 2025 que poderiam somar na prova).
 */
routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/executivo/semear',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    if (
      String(e.auth.getString('email') || '').toLowerCase() !==
      'gestao.fixture.fechamento@haisan.com.br'
    ) {
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    }
    var idTeste = ''
    try {
      const es = $app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)
      if (es.length > 0) idTeste = es[0].id
    } catch (e0) {}
    if (idTeste === '') return e.json(404, { ok: false, erro: 'empresa TESTE não existe' })
    const body = e.requestInfo().body || {}
    const metricas = Array.isArray(body.metricas) ? body.metricas : []
    const leads = Array.isArray(body.leads) ? body.leads : []
    if (metricas.length > 300 || leads.length > 150) {
      return e.json(422, { ok: false, erro: 'lote grande demais' })
    }
    const data2025 = (s) => /^2025-\d{2}-\d{2}$/.test(String(s || ''))
    for (const m of metricas)
      if (!data2025(m.data)) return e.json(422, { ok: false, erro: 'métrica fora de 2025' })
    for (const l of leads) {
      if (!data2025(l.data_lead)) return e.json(422, { ok: false, erro: 'lead fora de 2025' })
      if (l.venda && !data2025(l.venda.em))
        return e.json(422, { ok: false, erro: 'venda fora de 2025' })
    }
    var gestaoId = e.auth.id
    const criados = { metricas: 0, leads: 0, eventos: 0, eventos_com_data: 0 }
    const colM = $app.findCollectionByNameOrId('metricas_diarias')
    var n = 0
    for (const m of metricas) {
      n++
      const r = new Record(colM)
      r.set('origem', 'fixture_5002')
      r.set('canal', String(m.canal || 'meta_ads'))
      r.set('natureza', String(m.natureza || 'pago'))
      r.set('conta_id', 'FX5002')
      r.set('conta_nome', 'FIXTURE 5002')
      r.set('campanha_id', 'FX5002-' + n)
      r.set('campanha_nome', 'FIXTURE 5002 campanha ' + n)
      r.set('objetivo', 'leads')
      r.set('data', String(m.data) + ' 12:00:00.000Z')
      r.set('gasto', Number(m.gasto) || 0)
      r.set('empresa', idTeste)
      $app.save(r)
      criados.metricas++
    }
    const colL = $app.findCollectionByNameOrId('crm_leads')
    const colE = $app.findCollectionByNameOrId('crm_lead_events')
    var k = 0
    for (const l of leads) {
      k++
      const r = new Record(colL)
      r.set('nome', 'FIXTURE 5002 lead ' + k)
      r.set('origem', 'manual')
      r.set('data_lead', String(l.data_lead) + ' 12:00:00.000Z')
      r.set('status', l.venda ? 'venda_realizada' : l.nao_cliente ? 'descartado' : 'entrada_lead')
      if (l.nao_cliente) r.set('motivo_perda', 'Não é cliente: prova 5002')
      if (l.venda) r.set('valor', Number(l.venda.valor) || 0)
      r.set('owner_id', gestaoId)
      r.set('fixture', true)
      r.set('origem_import', 'prova_5002')
      r.set('empresa', idTeste)
      $app.save(r)
      criados.leads++
      if (l.venda) {
        const ev = new Record(colE)
        ev.set('lead_id', r.id)
        ev.set('tipo', 'status')
        ev.set('texto', 'status: negociacao → venda_realizada (prova 5002)')
        ev.set('user_id', gestaoId)
        ev.set('fixture', true)
        ev.set('empresa', idTeste)
        ev.set('dedupe_key', 'prova_5002')
        const quando = String(l.venda.em) + ' 12:00:00.000Z'
        try {
          ev.setRaw('created', quando)
        } catch (eRaw) {}
        $app.save(ev)
        criados.eventos++
        try {
          const lido = $app.findRecordById('crm_lead_events', ev.id)
          if (String(lido.get('created') || '').slice(0, 10) === String(l.venda.em))
            criados.eventos_com_data++
        } catch (eL) {}
      }
    }
    return e.json(201, { ok: true, criados: criados })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/executivo/limpar',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    if (
      String(e.auth.getString('email') || '').toLowerCase() !==
      'gestao.fixture.fechamento@haisan.com.br'
    ) {
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    }
    var idTeste = ''
    try {
      const es = $app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)
      if (es.length > 0) idTeste = es[0].id
    } catch (e0) {}
    if (idTeste === '') return e.json(404, { ok: false, erro: 'empresa TESTE não existe' })
    const apagados = { metricas: 0, leads: 0, eventos: 0 }
    const alvo = [
      [
        'eventos',
        'crm_lead_events',
        "dedupe_key='prova_5002' && fixture=true && empresa='" + idTeste + "'",
      ],
      [
        'leads',
        'crm_leads',
        "origem_import='prova_5002' && fixture=true && empresa='" + idTeste + "'",
      ],
      ['metricas', 'metricas_diarias', "origem='fixture_5002' && empresa='" + idTeste + "'"],
    ]
    for (const a of alvo) {
      for (var volta = 0; volta < 10; volta++) {
        var lote = []
        try {
          lote = $app.findRecordsByFilter(a[1], a[2], '', 200, 0)
        } catch (eF) {}
        if (lote.length === 0) break
        for (const r of lote) {
          $app.delete(r)
          apagados[a[0]]++
        }
      }
    }
    return e.json(200, { ok: true, apagados: apagados })
  },
  $apis.requireAuth(),
)

routerAdd(
  'GET',
  '/backend/v1/fixtures/elenco/executivo/estado',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    if (
      String(e.auth.getString('email') || '').toLowerCase() !==
      'gestao.fixture.fechamento@haisan.com.br'
    ) {
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    }
    var idTeste = ''
    try {
      const es = $app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)
      if (es.length > 0) idTeste = es[0].id
    } catch (e0) {}
    if (idTeste === '') return e.json(404, { ok: false, erro: 'empresa TESTE não existe' })
    const conta = (col, f) => {
      try {
        return $app.findRecordsByFilter(col, f, '', 1000, 0).length
      } catch (x) {
        return -1
      }
    }
    const t = "empresa='" + idTeste + "'"
    const ano = "'2025-01-01 00:00:00.000Z'"
    const fimAno = "'2025-12-31 23:59:59.999Z'"
    return e.json(200, {
      ok: true,
      prova: {
        metricas: conta('metricas_diarias', "origem='fixture_5002' && " + t),
        leads: conta('crm_leads', "origem_import='prova_5002' && fixture=true && " + t),
        eventos: conta('crm_lead_events', "dedupe_key='prova_5002' && fixture=true && " + t),
      },
      outros_teste_2025: {
        metricas: conta(
          'metricas_diarias',
          "origem!='fixture_5002' && " + t + ' && data >= ' + ano + ' && data <= ' + fimAno,
        ),
        leads: conta(
          'crm_leads',
          "origem_import!='prova_5002' && fixture=true && " +
            t +
            ' && ((data_lead >= ' +
            ano +
            ' && data_lead <= ' +
            fimAno +
            ") || (data_lead = '' && created >= " +
            ano +
            ' && created <= ' +
            fimAno +
            '))',
        ),
        eventos_fixture_2025: conta(
          'crm_lead_events',
          "dedupe_key!='prova_5002' && fixture=true && created >= " +
            ano +
            ' && created <= ' +
            fimAno,
        ),
      },
    })
  },
  $apis.requireAuth(),
)
