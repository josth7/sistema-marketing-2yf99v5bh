/// <reference path="../pb_data/types.d.ts" />
/**
 * Fixtures da SPEC-4-008 / SPEC-5-001 (rotina quinzenal) — só prova, 24/11.
 *
 * Todas: login obrigatório e SÓ a conta gestao.fixture.fechamento; agem só na
 * empresa TESTE e em registros `fixture=true`. Nenhuma envia nada para fora
 * (a única chamada HTTP é para as rotas assinadas do próprio sistema).
 *
 * POST /backend/v1/fixtures/elenco/rotina/evento { inicio, fim, manual?, sem_linha? }
 *   Cria o evento fixture de quinzena fechada da TESTE e a execução `pendente`,
 *   como o cron RN-03 faz. Mesmo período de novo → devolve o mesmo evento.
 *   Evento `loop01fx:` não vai ao pull do Maestro real (analises.js).
 * POST /backend/v1/fixtures/elenco/rotina/maestro { evento_id, passos, motivo, conteudo }
 *   Faz o papel do Maestro num evento fixture da TESTE chamando as ROTAS
 *   ASSINADAS de verdade (consumir, POST /analises, concluir, erro), com o HMAC
 *   calculado aqui dentro — o segredo nunca sai do servidor. Devolve o
 *   `canal_estado` como estava (a prova não mascara a saúde real do canal).
 * POST /backend/v1/fixtures/elenco/rotina/execucao { rotina, inicio, fim, resultado, manual, horas_atras, motivo }
 *   Grava uma execução fixture da TESTE (contador da SPEC-5-001 e execução
 *   "parada" com início retroativo para a prova das 48 h).
 * POST /backend/v1/fixtures/elenco/rotina/cron
 *   Roda a regra das 48 h do cron do canal só nas execuções fixture da TESTE.
 * POST /backend/v1/fixtures/elenco/rotina/relatorio-fonte { inicio, fim }
 *   Cria um relatório fixture (scope `fixture`, template `prova-5001`) para a
 *   prova da republicação manual pela rota real.
 * GET  /backend/v1/fixtures/elenco/rotina/estado
 *   Contagens (só leitura) da TESTE e a baseline da Haisan (só números).
 * POST /backend/v1/fixtures/elenco/rotina/limpar
 *   Apaga o que as provas criaram (execuções, vereditos, análises, eventos,
 *   relatórios e itens de caixa fixture da TESTE desta prova).
 */

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/rotina/evento',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    if (
      String(e.auth.getString('email') || '').toLowerCase() !==
      'gestao.fixture.fechamento@haisan.com.br'
    )
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    const app = $app
    var idTeste = ''
    try {
      const es = app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)
      if (es.length > 0) idTeste = es[0].id
    } catch (e0) {}
    if (idTeste === '') return e.json(404, { ok: false, erro: 'empresa TESTE não existe' })
    const b = e.requestInfo().body || {}
    const ini = String(b.inicio || '')
    const fim = String(b.fim || '')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ini) || !/^\d{4}-\d{2}-\d{2}$/.test(fim) || fim < ini)
      return e.json(422, { ok: false, erro: 'inicio e fim AAAA-MM-DD' })
    const dedupe = 'loop01fx:' + idTeste + ':' + ini + ':' + fim
    const ex = app.findRecordsByFilter('analysis_events', "dedupe_key='" + dedupe + "'", '', 1, 0)
    if (ex.length > 0) return e.json(200, { ok: true, replay: true, evento_id: ex[0].id })
    const agora = new Date().toISOString()
    const ev = new Record(app.findCollectionByNameOrId('analysis_events'))
    ev.set(
      'uuid',
      'evt-loop01fx-' + agora.replace(/[-:TZ.]/g, '') + '-' + Math.floor(Math.random() * 900 + 100),
    )
    ev.set('tipo', 'periodo_fechado')
    ev.set('origem', b.manual === true ? 'solicitacao_manual' : 'automatico')
    ev.set('empresa', idTeste)
    ev.set('period_start', ini)
    ev.set('period_end', fim)
    ev.set('scope', JSON.stringify({ contas: [], canais: [] }))
    ev.set('tipos_esperados', JSON.stringify(['diagnostico_periodo']))
    ev.set('payload_resumo', JSON.stringify({ fixture: true, prova: 'SPEC-4-008' }))
    ev.set('instrucoes', 'Evento FIXTURE da empresa TESTE (prova da SPEC-4-008).')
    ev.set('dados_parciais', false)
    ev.set('estado', 'pendente')
    ev.set('dedupe_key', dedupe)
    // manual: criado pela pessoa (como o pedido da tela) — a rota real lê `created_by`
    ev.set('created_by', b.manual === true ? e.auth.id : 'fixture-loop01')
    ev.set('fixture', true)
    app.save(ev)
    // sem_linha: a linha nasce na rota real (consumir), que lê a origem do evento
    if (b.sem_linha === true) return e.json(201, { ok: true, replay: false, evento_id: ev.id })
    // execução `pendente` — mesmo registro que o cron RN-03 faz
    const r = new Record(app.findCollectionByNameOrId('rotina_execucoes'))
    r.set('chave', 'evt:' + ev.id)
    r.set('rotina', 'analise_quinzenal')
    r.set('empresa', idTeste)
    r.set('periodo_inicio', ini)
    r.set('periodo_fim', fim)
    r.set('evento_id', ev.id)
    r.set('criado_em', agora)
    r.set('resultado', 'pendente')
    r.set('manual', b.manual === true)
    r.set('fixture', true)
    r.set('tentativas', 0)
    app.save(r)
    return e.json(201, { ok: true, replay: false, evento_id: ev.id, execucao_id: r.id })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/rotina/maestro',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    if (
      String(e.auth.getString('email') || '').toLowerCase() !==
      'gestao.fixture.fechamento@haisan.com.br'
    )
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    const app = $app
    var idTeste = ''
    try {
      const es = app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)
      if (es.length > 0) idTeste = es[0].id
    } catch (e0) {}
    const b = e.requestInfo().body || {}
    var ev = null
    try {
      ev = app.findRecordById('analysis_events', String(b.evento_id || ''))
    } catch (e1) {}
    if (
      !ev ||
      ev.get('fixture') !== true ||
      idTeste === '' ||
      String(ev.get('empresa') || '') !== idTeste ||
      String(ev.get('dedupe_key') || '').indexOf('loop01fx:') !== 0
    )
      return e.json(404, { ok: false, erro: 'evento fixture da rotina (TESTE) não encontrado' })
    let seg = ''
    try {
      const v = $secrets.get('MAESTRO_SHARED_SECRET')
      if (v) seg = String(v)
    } catch (eS) {}
    var canal = null
    try {
      const rc = app.findRecordsByFilter('canal_estado', '', '', 1, 0)
      if (rc.length > 0) canal = rc[0]
    } catch (eC) {}
    if (!seg && canal) seg = String(canal.get('segredo_teste') || '')
    if (!seg) return e.json(503, { ok: false, erro: 'canal sem segredo configurado' })
    const antes = canal
      ? {
          ultimo_consumo_em: canal.get('ultimo_consumo_em'),
          ciclos_sem_consumo: canal.get('ciclos_sem_consumo'),
          atualizado_em: canal.get('atualizado_em'),
        }
      : null
    const canon = function c(o) {
      if (o === null) return 'null'
      if (Array.isArray(o)) {
        const p = []
        for (const v of o) p.push(c(v))
        return '[' + p.join(',') + ']'
      }
      if (typeof o === 'object') {
        const ks = []
        for (const k in o) {
          if (Object.prototype.hasOwnProperty.call(o, k)) ks.push(k)
        }
        ks.sort()
        const p = []
        for (const k of ks) p.push(JSON.stringify(k) + ':' + c(o[k]))
        return '{' + p.join(',') + '}'
      }
      return JSON.stringify(o)
    }
    const base = 'https://sistema-marketing-1f51e.shrd03.internal.goskip.dev'
    const chamar = (caminho, corpo, corpoAssinado) => {
      const ts = String(Math.floor(Date.now() / 1000))
      const assin = $security.hs256(ts + '.POST.' + caminho + '.' + corpoAssinado, seg)
      try {
        const res = $http.send({
          url: base + caminho,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Maestro-Timestamp': ts,
            'X-Maestro-Signature': assin,
          },
          body: JSON.stringify(corpo),
          timeout: 20,
        })
        return { status: res.statusCode, resposta: res.json }
      } catch (eH) {
        return { status: 0, erro: String(eH).slice(0, 160) }
      }
    }
    const passos = Array.isArray(b.passos) ? b.passos : ['consumir', 'analise', 'concluir']
    const saida = []
    for (const p of passos) {
      if (p === 'consumir') {
        saida.push({
          passo: p,
          r: chamar('/backend/v1/analises/eventos/' + ev.id + '/consumir', {}, ''),
        })
      } else if (p === 'concluir') {
        saida.push({
          passo: p,
          r: chamar('/backend/v1/analises/eventos/' + ev.id + '/concluir', {}, ''),
        })
      } else if (p === 'erro') {
        saida.push({
          passo: p,
          r: chamar(
            '/backend/v1/analises/eventos/' + ev.id + '/erro',
            { motivo: String(b.motivo || 'erro de teste') },
            '',
          ),
        })
      } else if (p === 'analise') {
        const corpo = {
          event_id: ev.id,
          tipo: 'diagnostico_periodo',
          alvo_ref: '',
          conteudo: String(
            b.conteudo ||
              'TESTE — diagnóstico fixture do período ' +
                String(ev.get('period_start')) +
                ' a ' +
                String(ev.get('period_end')) +
                '. Em uma frase: prova do registro da rotina.',
          ),
          modelo: 'fixture-maestro-simulado',
          evidencias: [],
        }
        saida.push({ passo: p, r: chamar('/backend/v1/analises', corpo, canon(corpo)) })
      }
    }
    // devolve a saúde do canal como estava (a prova não conta como consumo real)
    if (canal && antes) {
      try {
        const c2 = app.findRecordById('canal_estado', canal.id)
        c2.set('ultimo_consumo_em', antes.ultimo_consumo_em)
        c2.set('ciclos_sem_consumo', antes.ciclos_sem_consumo)
        c2.set('atualizado_em', antes.atualizado_em)
        app.save(c2)
      } catch (eR) {}
    }
    return e.json(200, { ok: true, passos: saida })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/rotina/execucao',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    if (
      String(e.auth.getString('email') || '').toLowerCase() !==
      'gestao.fixture.fechamento@haisan.com.br'
    )
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    const app = $app
    var idTeste = ''
    try {
      const es = app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)
      if (es.length > 0) idTeste = es[0].id
    } catch (e0) {}
    if (idTeste === '') return e.json(404, { ok: false, erro: 'empresa TESTE não existe' })
    const b = e.requestInfo().body || {}
    const rotina = String(b.rotina || '')
    const resultado = String(b.resultado || '')
    if (['analise_quinzenal', 'relatorio_quinzenal', 'parecer_concorrentes'].indexOf(rotina) < 0)
      return e.json(422, { ok: false, erro: 'rotina inválida' })
    if (['pendente', 'em_andamento', 'ok', 'falhou'].indexOf(resultado) < 0)
      return e.json(422, { ok: false, erro: 'resultado inválido' })
    const ini = String(b.inicio || '')
    const fim = String(b.fim || '')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ini) || !/^\d{4}-\d{2}-\d{2}$/.test(fim))
      return e.json(422, { ok: false, erro: 'inicio e fim AAAA-MM-DD' })
    const horas = Number(b.horas_atras || 0)
    const quando = new Date(
      Date.now() - (Number.isFinite(horas) ? horas : 0) * 3600 * 1000,
    ).toISOString()
    const r = new Record(app.findCollectionByNameOrId('rotina_execucoes'))
    r.set(
      'chave',
      'fx:' +
        idTeste +
        ':' +
        rotina +
        ':' +
        ini +
        ':' +
        Date.now() +
        ':' +
        Math.floor(Math.random() * 1000),
    )
    r.set('rotina', rotina)
    r.set('empresa', idTeste)
    r.set('periodo_inicio', ini)
    r.set('periodo_fim', fim)
    r.set('criado_em', quando)
    if (resultado !== 'pendente') r.set('iniciou_em', quando)
    if (resultado === 'ok' || resultado === 'falhou') r.set('terminou_em', quando)
    r.set('resultado', resultado)
    r.set('motivo', String(b.motivo || '').slice(0, 500))
    r.set(
      'analise_id',
      String(b.analise_id || (resultado === 'ok' ? 'fx-' + rotina.slice(0, 3) + '-' + ini : '')),
    )
    r.set('manual', b.manual === true)
    r.set('fixture', true)
    r.set('tentativas', resultado === 'pendente' ? 0 : 1)
    app.save(r)
    return e.json(201, { ok: true, id: r.id })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/rotina/cron',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    if (
      String(e.auth.getString('email') || '').toLowerCase() !==
      'gestao.fixture.fechamento@haisan.com.br'
    )
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    const app = $app
    var idTeste = ''
    try {
      const es = app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)
      if (es.length > 0) idTeste = es[0].id
    } catch (e0) {}
    if (idTeste === '') return e.json(404, { ok: false, erro: 'empresa TESTE não existe' })
    // mesma regra do cron analise_periodo_fechado (bloco SPEC-4-008), só fixture da TESTE
    const limite = Date.now() - 48 * 3600 * 1000
    const agora = new Date().toISOString()
    var marcadas = 0
    const abertas = app.findRecordsByFilter(
      'rotina_execucoes',
      "(resultado='pendente' || resultado='em_andamento') && fixture=true && empresa='" +
        idTeste +
        "'",
      '',
      500,
      0,
    )
    for (const r of abertas) {
      const ref = String(r.get('iniciou_em') || '') || String(r.get('criado_em') || '')
      const t = ref === '' ? NaN : new Date(ref.replace(' ', 'T')).getTime()
      if (!Number.isFinite(t) || t > limite) continue
      r.set('resultado', 'falhou')
      r.set(
        'motivo',
        String(r.get('chave') || '').indexOf('semevt:') === 0
          ? ('sem evento da quinzena em 48 h — ' + String(r.get('motivo') || '')).slice(0, 500)
          : 'sem resposta do Maestro',
      )
      r.set('terminou_em', agora)
      app.save(r)
      marcadas++
    }
    return e.json(200, { ok: true, marcadas: marcadas, abertas: abertas.length })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/rotina/relatorio-fonte',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    if (
      String(e.auth.getString('email') || '').toLowerCase() !==
      'gestao.fixture.fechamento@haisan.com.br'
    )
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    const app = $app
    var idTeste = ''
    try {
      const es = app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)
      if (es.length > 0) idTeste = es[0].id
    } catch (e0) {}
    if (idTeste === '') return e.json(404, { ok: false, erro: 'empresa TESTE não existe' })
    const b = e.requestInfo().body || {}
    const ini = String(b.inicio || '')
    const fim = String(b.fim || '')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ini) || !/^\d{4}-\d{2}-\d{2}$/.test(fim))
      return e.json(422, { ok: false, erro: 'inicio e fim AAAA-MM-DD' })
    const ex = app.findRecordsByFilter(
      'reports',
      "period_start='" +
        ini +
        "' && period_end='" +
        fim +
        "' && scope='fixture' && template_version='prova-5001' && report_revision=1",
      '',
      1,
      0,
    )
    if (ex.length > 0) return e.json(200, { ok: true, replay: true, id: ex[0].id })
    const rec = new Record(app.findCollectionByNameOrId('reports'))
    rec.set('uuid', 'prova-5001-' + Date.now())
    rec.set('period_start', ini)
    rec.set('period_end', fim)
    rec.set('quinzena', Number(ini.slice(8, 10)) === 1 ? 1 : 2)
    rec.set('scope', 'fixture')
    rec.set('template_version', 'prova-5001')
    rec.set('policy_version', '1')
    rec.set('report_revision', 1)
    rec.set('generated_at', new Date().toISOString())
    rec.set('state', 'delivered')
    rec.set('origem', 'fixture')
    rec.set('revision_reason', 'PROVA-5-001 fonte fixture')
    rec.set('data_snapshot_json', JSON.stringify({ pago: null, organico: null }))
    rec.set('empresa', idTeste)
    app.save(rec)
    return e.json(201, { ok: true, id: rec.id })
  },
  $apis.requireAuth(),
)

routerAdd(
  'GET',
  '/backend/v1/fixtures/elenco/rotina/estado',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    if (
      String(e.auth.getString('email') || '').toLowerCase() !==
      'gestao.fixture.fechamento@haisan.com.br'
    )
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    const app = $app
    var idTeste = ''
    var idHaisan = ''
    try {
      const es = app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)
      if (es.length > 0) idTeste = es[0].id
      const hs = app.findRecordsByFilter('empresas', "apelido='Haisan'", '', 1, 0)
      if (hs.length > 0) idHaisan = hs[0].id
    } catch (e0) {}
    if (idTeste === '') return e.json(404, { ok: false, erro: 'empresa TESTE não existe' })
    const contar = (col, filtro) => {
      try {
        return app.findRecordsByFilter(col, filtro, '', 1000, 0).length
      } catch (x) {
        return -1
      }
    }
    const b = {}
    const evId = String((e.requestInfo().query || {})['evento_id'] || '')
    if (/^[a-z0-9]{15}$/.test(evId)) {
      b.execucoes_do_evento = []
      for (const r of app.findRecordsByFilter(
        'rotina_execucoes',
        "evento_id='" + evId + "' && fixture=true",
        '',
        20,
        0,
      )) {
        b.execucoes_do_evento.push({
          id: r.id,
          resultado: String(r.get('resultado') || ''),
          motivo: String(r.get('motivo') || ''),
          analise_id: String(r.get('analise_id') || ''),
          manual: r.get('manual') === true,
          tentativas: Number(r.get('tentativas') || 0),
          iniciou_em: String(r.get('iniciou_em') || ''),
          terminou_em: String(r.get('terminou_em') || ''),
        })
      }
      b.analises_do_evento = contar('analyses', "event_id='" + evId + "'")
      try {
        b.estado_evento = String(app.findRecordById('analysis_events', evId).get('estado') || '')
      } catch (eE) {}
    }
    // baseline da Haisan (só números; mesma regra da rota /rotina/execucoes)
    const quinz = [
      ['2026-10-01', '2026-10-15'],
      ['2026-10-16', '2026-10-31'],
      ['2026-11-01', '2026-11-15'],
    ]
    const det = []
    var com = 0
    for (const q of quinz) {
      const tipos = []
      try {
        for (const a of app.findRecordsByFilter(
          'analyses',
          "period_start='" +
            q[0] +
            "' && period_end='" +
            q[1] +
            "' && fixture=false && (empresa='" +
            idHaisan +
            "' || empresa='')",
          '',
          50,
          0,
        )) {
          const t = String(a.get('tipo') || '')
          if (t !== 'parecer_concorrentes' && tipos.indexOf(t) < 0) tipos.push(t)
        }
      } catch (eA) {}
      if (tipos.length > 0) com++
      det.push({ inicio: q[0], fim: q[1], com_analise: tipos.length > 0, tipos: tipos })
    }
    return e.json(
      200,
      Object.assign(
        {
          ok: true,
          teste: {
            execucoes: contar('rotina_execucoes', "empresa='" + idTeste + "' && fixture=true"),
            vereditos: contar('loop_vereditos', "empresa='" + idTeste + "'"),
            eventos_loop01fx: contar('analysis_events', "dedupe_key~'loop01fx:'"),
            relatorios_prova: contar('reports', "template_version='prova-5001'"),
          },
          reais: {
            execucoes: contar('rotina_execucoes', 'fixture=false'),
          },
          baseline_haisan: { quinzenas: quinz.length, com_analise: com, detalhe: det },
          // portas do ciclo real (só contagens): sem política aprovada o cron não cria evento
          portas_ciclo_real: (function () {
            var aviso = null
            try {
              for (const a of app.findRecordsByFilter(
                'canal_avisos',
                "tipo='rn03_sem_evento'",
                '',
                500,
                0,
              )) {
                const atA = String(a.get('at') || '')
                if (!aviso || atA > aviso.at)
                  aviso = { at: atA, motivo: String(a.get('motivo') || '').slice(0, 200) }
              }
            } catch (eAv) {}
            return {
              politica_analise_real_aprovada: contar(
                'analysis_policy',
                "fixture=false && enabled=true && approved_at!=''",
              ),
              politica_relatorio_real_aprovada: contar(
                'report_policy',
                "fixture=false && enabled=true && approved_at!=''",
              ),
              eventos_rn03_desde_01_10: contar(
                'analysis_events',
                "dedupe_key~'rn03-' && created >= '2026-10-01'",
              ),
              relatorios_reais_desde_01_10: contar(
                'reports',
                "scope='' && period_start >= '2026-10-01' && report_revision=1",
              ),
              ultimo_aviso_rn03_sem_evento: aviso,
            }
          })(),
        },
        b,
      ),
    )
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/rotina/limpar',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    if (
      String(e.auth.getString('email') || '').toLowerCase() !==
      'gestao.fixture.fechamento@haisan.com.br'
    )
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    const app = $app
    var idTeste = ''
    try {
      const es = app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)
      if (es.length > 0) idTeste = es[0].id
    } catch (e0) {}
    if (idTeste === '') return e.json(404, { ok: false, erro: 'empresa TESTE não existe' })
    const apagados = {
      execucoes: 0,
      vereditos: 0,
      analises: 0,
      resumos: 0,
      eventos: 0,
      relatorios: 0,
      caixa: 0,
    }
    const del = (col, filtro, chave) => {
      try {
        for (const r of app.findRecordsByFilter(col, filtro, '', 500, 0)) {
          app.delete(r)
          apagados[chave]++
        }
      } catch (x) {}
    }
    // eventos da prova (loop01fx) da TESTE: análises e resumos primeiro (relação)
    for (const ev of app.findRecordsByFilter(
      'analysis_events',
      "dedupe_key~'loop01fx:' && fixture=true && empresa='" + idTeste + "'",
      '',
      200,
      0,
    )) {
      del('report_ai_summaries', "event_id='" + ev.id + "'", 'resumos')
      del('analyses', "event_id='" + ev.id + "'", 'analises')
      try {
        app.delete(ev)
        apagados.eventos++
      } catch (x) {}
    }
    // relatórios da prova (fonte prova-5001 + republicações dela) e itens de caixa
    for (const rp of app.findRecordsByFilter(
      'reports',
      "template_version='prova-5001' && scope='fixture'",
      '',
      100,
      0,
    )) {
      del('inbox_items', "report_id='" + rp.id + "'", 'caixa')
      try {
        app.delete(rp)
        apagados.relatorios++
      } catch (x) {}
    }
    del('rotina_execucoes', "empresa='" + idTeste + "' && fixture=true", 'execucoes')
    // execuções fixture sem empresa nascidas da republicação/relatório de prova
    del('rotina_execucoes', "fixture=true && empresa='' && chave~'relman:'", 'execucoes')
    del('loop_vereditos', "empresa='" + idTeste + "'", 'vereditos')
    return e.json(200, { ok: true, apagados: apagados })
  },
  $apis.requireAuth(),
)
