/// <reference path="../pb_data/types.d.ts" />
/**
 * Fixtures da SPEC-4-006 (conversões com prova) — só prova, 24/11.
 *
 * Todas: login obrigatório e SÓ a conta gestao.fixture.fechamento. Agem só na
 * empresa TESTE e em conversões `fixture=true` marcadas 'prova-4-006'.
 * NENHUMA chama a Meta ou o Google: as respostas das plataformas são
 * SIMULADAS e gravadas direto no banco pelo MESMO bloco de gravação do cron
 * wa_conversao_meta e da confirmação do Google (RESPCONV, RN-4-16).
 *
 * POST /backend/v1/fixtures/elenco/conversoes/semear
 *   2 leads fixture na TESTE (origem_import='prova-4-006', sem telefone): um
 *   para o vendedor fixture registrar a venda pela rota real (prova de que a
 *   conversão herda fixture=true) e um com 5 conversões fixture em estados
 *   diferentes (pendente, com gclid, com hash, mais de 7 dias).
 * POST /backend/v1/fixtures/elenco/conversoes/{id}/meta   { status, corpo }
 *   Grava numa conversão de prova a resposta SIMULADA da Meta como o cron grava.
 * POST /backend/v1/fixtures/elenco/conversoes/{id}/google { estado, erro, resposta }
 *   Confirmação do Google como a rota assinada do Maestro (sem assinatura,
 *   só conversão de prova), inclusive a idempotência.
 * GET  /backend/v1/fixtures/elenco/conversoes/cru?lead=ID
 *   Linhas cruas das conversões fixture=true (sem nome nem telefone) para a
 *   contagem direta; com `lead`, as conversões desse lead e se entrariam na
 *   fila da Meta (filtro do cron) ou do Google (filtro da rota pendentes).
 * POST /backend/v1/fixtures/elenco/conversoes/limpar
 *   Apaga conversões, eventos e leads 'prova-4-006' da TESTE.
 */

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/conversoes/semear',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    const email = String(e.auth.getString('email') || '').toLowerCase()
    if (email !== 'gestao.fixture.fechamento@haisan.com.br') {
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    }
    var idTeste = ''
    try {
      const es = $app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)
      if (es.length > 0) idTeste = es[0].id
    } catch (e0) {}
    if (idTeste === '') return e.json(404, { ok: false, erro: 'empresa TESTE não existe' })
    const ja = $app.findRecordsByFilter(
      'crm_leads',
      "empresa='" + idTeste + "' && fixture=true && origem_import='prova-4-006'",
      '',
      1,
      0,
    )
    if (ja.length > 0) return e.json(409, { ok: false, erro: 'já semeado — chame /limpar antes' })
    var vendId = ''
    try {
      const vs = $app.findRecordsByFilter(
        'users',
        "email='vendedor.fixture.fechamento@haisan.com.br'",
        '',
        1,
        0,
      )
      if (vs.length > 0) vendId = vs[0].id
    } catch (eV) {}
    if (vendId === '') return e.json(404, { ok: false, erro: 'vendedor fixture não existe' })
    const colL = $app.findCollectionByNameOrId('crm_leads')
    const agora = new Date().toISOString().replace('T', ' ')
    const criarLead = (nome) => {
      const l = new Record(colL)
      l.set('nome', 'PROVA-4-006 ' + nome)
      l.set('origem', 'whatsapp')
      l.set('data_lead', agora)
      l.set('status', 'entrada_lead')
      l.set('owner_id', vendId)
      l.set('empresa', idTeste)
      l.set('fixture', true)
      l.set('origem_import', 'prova-4-006')
      $app.save(l)
      return l
    }
    const lv = criarLead('lead venda')
    const ls = criarLead('lead simulado')
    const colC = $app.findCollectionByNameOrId('conversion_events')
    const ids = {}
    for (var n = 1; n <= 5; n++) {
      const c = new Record(colC)
      c.set('lead_id', ls.id)
      c.set('valor', 100 * n)
      c.set('canal', 'whatsapp')
      c.set('descricao', 'PROVA-4-006 venda simulada ' + n)
      c.set('estado', 'pending')
      c.set('fixture', true)
      c.set('event_name', 'Purchase')
      c.set('event_id', 'fixture-prova-4-006-' + n)
      c.set('dedupe_key', 'prova-4-006:' + n)
      c.set('origem_plataforma', 'meta')
      c.set('empresa', idTeste)
      c.set('tentativas', 0)
      if (n === 1) c.set('gclid', 'FIXTURE_GCLID_4006')
      if (n === 3) c.set('ph_google_sha256', $security.sha256('fixture-prova-4-006'))
      if (n === 5) {
        c.set('estado', 'erro')
        c.set('tentativas', 3)
        c.set('ultimo_erro', 'venda registrada há mais de 7 dias — a Meta não aceita mais')
      }
      $app.save(c)
      ids[String(n)] = c.id
    }
    return e.json(200, {
      ok: true,
      leads: { venda: lv.id, simulado: ls.id },
      conversoes: ids,
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/conversoes/{id}/meta',
  (e) => {
    // ===== resposta resumida das plataformas (SPEC-4-006, RN-4-16) — bloco
    // idêntico em wa_conversao_meta.js, wa_conversoes_google.js e
    // fixtures_conversoes.js (o JSVM não deixa compartilhar função) =====
    const RESPCONV = (() => {
      const filtrar = (t) => {
        var s = String(t || '')
        s = s.replace(/\S*@\S*/g, '[removido]')
        s = s.replace(/\S+\s*["“”'‘’][^"“”'‘’]{1,80}["“”'‘’]/g, '[removido]')
        s = s.replace(/[+(]?[0-9][0-9\s().+\-]*[0-9]\)?/g, (m) =>
          m.replace(/[^0-9]/g, '').length >= 8 ? '[removido]' : m,
        )
        return s.replace(/\s+/g, ' ').trim().slice(0, 200)
      }
      const codigos = (t) => {
        const out = []
        const m = String(t || '').match(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g) || []
        for (const c of m) if (out.indexOf(c) < 0 && out.length < 8) out.push(c.slice(0, 60))
        return out
      }
      const limpaId = (t) =>
        String(t || '')
          .replace(/[^A-Za-z0-9_\-]/g, '')
          .slice(0, 40)
      const meta = (status, corpo) => {
        var recebidos = 0
        var trace = ''
        var code = ''
        var msg = ''
        try {
          const j = JSON.parse(String(corpo || ''))
          recebidos = Number(j.events_received || 0) || 0
          trace = limpaId(j.fbtrace_id || (j.error && j.error.fbtrace_id) || '')
          if (j.error) {
            code =
              String(j.error.code || '') +
              (j.error.error_subcode ? '/' + String(j.error.error_subcode) : '')
            msg = filtrar(j.error.error_user_msg || j.error.message || j.error.title || '')
          }
        } catch (eJ) {
          msg = filtrar(corpo)
        }
        code = code.replace(/[^0-9\/]/g, '').slice(0, 20)
        const partes = ['HTTP ' + Number(status || 0), 'events_received=' + recebidos]
        if (trace !== '') partes.push('fbtrace_id=' + trace)
        if (code !== '') partes.push('erro=' + code)
        if (msg !== '') partes.push('msg: ' + msg)
        return { recebidos: recebidos, resposta: partes.join(' · ').slice(0, 400) }
      }
      const google = (estado, resposta, erro) => {
        const cs = codigos(String(resposta || '') + ' ' + String(erro || ''))
        const est = String(estado || '')
          .toLowerCase()
          .replace(/[^a-z_]/g, '')
          .slice(0, 20)
        return {
          codigos: cs,
          resposta: ('estado=' + est + (cs.length > 0 ? ' · códigos: ' + cs.join(',') : '')).slice(
            0,
            400,
          ),
        }
      }
      return { filtrar: filtrar, codigos: codigos, meta: meta, google: google }
    })()
    // ===== fim do bloco RESPCONV =====
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    const email = String(e.auth.getString('email') || '').toLowerCase()
    if (email !== 'gestao.fixture.fechamento@haisan.com.br') {
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    }
    var idTeste = ''
    try {
      const es = $app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)
      if (es.length > 0) idTeste = es[0].id
    } catch (e0) {}
    if (idTeste === '') return e.json(404, { ok: false, erro: 'empresa TESTE não existe' })
    var conv = null
    try {
      conv = $app.findRecordById('conversion_events', String(e.request.pathValue('id') || ''))
    } catch (eC) {}
    if (
      !conv ||
      !conv.getBool('fixture') ||
      String(conv.get('empresa') || '') !== idTeste ||
      String(conv.get('dedupe_key') || '').indexOf('prova-4-006') !== 0
    ) {
      return e.json(404, { ok: false, erro: 'conversão de prova não encontrada' })
    }
    const body = e.requestInfo().body || {}
    const status = Number(body.status || 0)
    const resp = String(body.corpo || '').slice(0, 400)
    const tentativas = Number(conv.get('tentativas') || 0)
    // ---------- mesma gravação do cron wa_conversao_meta ----------
    var recebidos = 0
    var errMsg = ''
    try {
      const j = JSON.parse(resp)
      recebidos = Number(j.events_received || 0)
      if (j.error) {
        const er = j.error
        errMsg = (
          String(er.error_user_msg || er.message || er.title || 'erro da Meta') +
          ' [code ' +
          String(er.code || '-') +
          (er.error_subcode ? '/' + String(er.error_subcode) : '') +
          (er.fbtrace_id ? ' trace ' + String(er.fbtrace_id) : '') +
          ']'
        ).slice(0, 330)
      }
    } catch (e7) {
      errMsg = resp.slice(0, 200)
    }
    var respMeta = { recebidos: recebidos, resposta: 'HTTP ' + status }
    try {
      errMsg = RESPCONV.filtrar(errMsg)
      respMeta = RESPCONV.meta(status, resp)
    } catch (eRF) {}
    conv.set('meta_events_received', respMeta.recebidos)
    conv.set('resposta_meta', respMeta.resposta)
    if (status === 200 && recebidos >= 1) {
      conv.set('estado', 'sent')
      conv.set('enviado_em', new Date().toISOString())
      conv.set('ultimo_erro', '')
      conv.set('meta_event_id', String(conv.get('event_id') || ''))
    } else if (status === 429) {
      conv.set('estado', 'pending')
      conv.set('tentativas', tentativas + 1)
      conv.set('ultimo_erro', '429 limite da Meta; nova tentativa')
    } else if (status === 401 || status === 403) {
      conv.set('estado', 'erro')
      conv.set('tentativas', 3)
      conv.set('ultimo_erro', status + ' token recusado: ' + errMsg)
    } else {
      conv.set('estado', 'erro')
      conv.set('tentativas', tentativas + 1)
      conv.set('ultimo_erro', status + ' ' + (errMsg || 'falha no envio'))
    }
    $app.save(conv)
    return e.json(200, {
      ok: true,
      id: conv.id,
      estado: String(conv.get('estado') || ''),
      meta_events_received: Number(conv.get('meta_events_received') || 0),
      resposta_meta: String(conv.get('resposta_meta') || ''),
      ultimo_erro: String(conv.get('ultimo_erro') || ''),
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/conversoes/{id}/google',
  (e) => {
    // ===== resposta resumida das plataformas (SPEC-4-006, RN-4-16) — bloco
    // idêntico em wa_conversao_meta.js, wa_conversoes_google.js e
    // fixtures_conversoes.js (o JSVM não deixa compartilhar função) =====
    const RESPCONV = (() => {
      const filtrar = (t) => {
        var s = String(t || '')
        s = s.replace(/\S*@\S*/g, '[removido]')
        s = s.replace(/\S+\s*["“”'‘’][^"“”'‘’]{1,80}["“”'‘’]/g, '[removido]')
        s = s.replace(/[+(]?[0-9][0-9\s().+\-]*[0-9]\)?/g, (m) =>
          m.replace(/[^0-9]/g, '').length >= 8 ? '[removido]' : m,
        )
        return s.replace(/\s+/g, ' ').trim().slice(0, 200)
      }
      const codigos = (t) => {
        const out = []
        const m = String(t || '').match(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g) || []
        for (const c of m) if (out.indexOf(c) < 0 && out.length < 8) out.push(c.slice(0, 60))
        return out
      }
      const limpaId = (t) =>
        String(t || '')
          .replace(/[^A-Za-z0-9_\-]/g, '')
          .slice(0, 40)
      const meta = (status, corpo) => {
        var recebidos = 0
        var trace = ''
        var code = ''
        var msg = ''
        try {
          const j = JSON.parse(String(corpo || ''))
          recebidos = Number(j.events_received || 0) || 0
          trace = limpaId(j.fbtrace_id || (j.error && j.error.fbtrace_id) || '')
          if (j.error) {
            code =
              String(j.error.code || '') +
              (j.error.error_subcode ? '/' + String(j.error.error_subcode) : '')
            msg = filtrar(j.error.error_user_msg || j.error.message || j.error.title || '')
          }
        } catch (eJ) {
          msg = filtrar(corpo)
        }
        code = code.replace(/[^0-9\/]/g, '').slice(0, 20)
        const partes = ['HTTP ' + Number(status || 0), 'events_received=' + recebidos]
        if (trace !== '') partes.push('fbtrace_id=' + trace)
        if (code !== '') partes.push('erro=' + code)
        if (msg !== '') partes.push('msg: ' + msg)
        return { recebidos: recebidos, resposta: partes.join(' · ').slice(0, 400) }
      }
      const google = (estado, resposta, erro) => {
        const cs = codigos(String(resposta || '') + ' ' + String(erro || ''))
        const est = String(estado || '')
          .toLowerCase()
          .replace(/[^a-z_]/g, '')
          .slice(0, 20)
        return {
          codigos: cs,
          resposta: ('estado=' + est + (cs.length > 0 ? ' · códigos: ' + cs.join(',') : '')).slice(
            0,
            400,
          ),
        }
      }
      return { filtrar: filtrar, codigos: codigos, meta: meta, google: google }
    })()
    // ===== fim do bloco RESPCONV =====
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    const email = String(e.auth.getString('email') || '').toLowerCase()
    if (email !== 'gestao.fixture.fechamento@haisan.com.br') {
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    }
    var idTeste = ''
    try {
      const es = $app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)
      if (es.length > 0) idTeste = es[0].id
    } catch (e0) {}
    if (idTeste === '') return e.json(404, { ok: false, erro: 'empresa TESTE não existe' })
    var conv = null
    try {
      conv = $app.findRecordById('conversion_events', String(e.request.pathValue('id') || ''))
    } catch (eC) {}
    if (
      !conv ||
      !conv.getBool('fixture') ||
      String(conv.get('empresa') || '') !== idTeste ||
      String(conv.get('dedupe_key') || '').indexOf('prova-4-006') !== 0
    ) {
      return e.json(404, { ok: false, erro: 'conversão de prova não encontrada' })
    }
    var body = {}
    try {
      body = e.requestInfo().body || {}
    } catch (eB) {}
    const estado = String(body.estado || '').toLowerCase()
    const erro = String(body.erro || '').slice(0, 300)
    if (['enviado', 'sent', 'erro', 'cancelado'].indexOf(estado) < 0) {
      return e.json(422, { ok: false, erro: 'estado inválido' })
    }
    // ---------- mesma gravação da rota POST /backend/v1/conversoes/{id}/google ----------
    const atual = String(conv.get('estado_google') || '')
    if (atual !== '' && atual !== 'pendente' && atual !== 'pending') {
      return e.json(200, {
        ok: true,
        id: conv.id,
        estado_google: atual,
        ja_confirmado: true,
        resposta_google: String(conv.get('resposta_google') || ''),
      })
    }
    const estadoFinal = estado === 'sent' ? 'enviado' : estado
    var respG = { codigos: [], resposta: 'estado=' + estadoFinal }
    try {
      respG = RESPCONV.google(estadoFinal, body.resposta, erro)
    } catch (eRG) {}
    conv.set('estado_google', estadoFinal)
    conv.set(
      'erro_google',
      estado === 'erro'
        ? respG.codigos.length > 0
          ? respG.codigos.join(',')
          : 'erro sem código'
        : '',
    )
    conv.set('resposta_google', respG.resposta)
    if (estado === 'enviado' || estado === 'sent') {
      conv.set('enviado_google_em', new Date().toISOString())
    }
    $app.save(conv)
    return e.json(200, {
      ok: true,
      id: conv.id,
      estado_google: String(conv.get('estado_google') || ''),
      erro_google: String(conv.get('erro_google') || ''),
      resposta_google: String(conv.get('resposta_google') || ''),
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'GET',
  '/backend/v1/fixtures/elenco/conversoes/cru',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    const email = String(e.auth.getString('email') || '').toLowerCase()
    if (email !== 'gestao.fixture.fechamento@haisan.com.br') {
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    }
    var idTeste = ''
    try {
      const es = $app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)
      if (es.length > 0) idTeste = es[0].id
    } catch (e0) {}
    if (idTeste === '') return e.json(404, { ok: false, erro: 'empresa TESTE não existe' })
    const linha = (c) => ({
      id: c.id,
      lead_id: String(c.get('lead_id') || ''),
      dedupe_key: String(c.get('dedupe_key') || ''),
      fixture: c.getBool('fixture'),
      valor: Number(c.get('valor') || 0),
      estado: String(c.get('estado') || ''),
      tentativas: Number(c.get('tentativas') || 0),
      ultimo_erro: String(c.get('ultimo_erro') || ''),
      estado_google: String(c.get('estado_google') || ''),
      erro_google: String(c.get('erro_google') || ''),
      tem_gclid: String(c.get('gclid') || '') !== '',
      tem_hash_google: String(c.get('ph_google_sha256') || '') !== '',
      meta_events_received: Number(c.get('meta_events_received') || 0) || 0,
      resposta_meta: String(c.get('resposta_meta') || ''),
      resposta_google: String(c.get('resposta_google') || ''),
      created: String(c.get('created') || ''),
    })
    const todas = $app.findRecordsByFilter('conversion_events', 'fixture=true', '', 5000, 0)
    const out = { ok: true, agora: new Date().toISOString(), linhas: todas.map(linha) }
    const leadQ = String(e.request.url.query().get('lead') || '').replace(/[^a-z0-9]/g, '')
    if (leadQ !== '') {
      var leadFixture = null
      try {
        leadFixture = $app.findRecordById('crm_leads', leadQ).getBool('fixture')
      } catch (eL) {}
      const doLead = $app.findRecordsByFilter(
        'conversion_events',
        "lead_id='" + leadQ + "'",
        '',
        10,
        0,
      )
      // filtro EXATO do cron wa_conversao_meta e da rota google/pendentes
      const filaMeta = $app.findRecordsByFilter(
        'conversion_events',
        "(estado='pending' || estado='erro') && tentativas<3 && fixture=false && lead_id='" +
          leadQ +
          "'",
        '',
        10,
        0,
      )
      const filaGoogle = $app.findRecordsByFilter(
        'conversion_events',
        "fixture=false && lead_id='" + leadQ + "'",
        '',
        10,
        0,
      )
      out.lead = {
        id: leadQ,
        fixture: leadFixture,
        conversoes: doLead.map(linha),
        na_fila_meta: filaMeta.length,
        na_fila_google: filaGoogle.length,
      }
    }
    return e.json(200, out)
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/conversoes/limpar',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    const email = String(e.auth.getString('email') || '').toLowerCase()
    if (email !== 'gestao.fixture.fechamento@haisan.com.br') {
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    }
    var idTeste = ''
    try {
      const es = $app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)
      if (es.length > 0) idTeste = es[0].id
    } catch (e0) {}
    if (idTeste === '') return e.json(404, { ok: false, erro: 'empresa TESTE não existe' })
    const leads = $app.findRecordsByFilter(
      'crm_leads',
      "empresa='" + idTeste + "' && fixture=true && origem_import='prova-4-006'",
      '',
      50,
      0,
    )
    const r = { conversoes: 0, eventos: 0, leads: 0 }
    for (const l of leads) {
      for (const c of $app.findRecordsByFilter(
        'conversion_events',
        "lead_id='" + l.id + "' && fixture=true",
        '',
        50,
        0,
      )) {
        $app.delete(c)
        r.conversoes++
      }
      for (const ev of $app.findRecordsByFilter(
        'crm_lead_events',
        "lead_id='" + l.id + "' && fixture=true",
        '',
        200,
        0,
      )) {
        $app.delete(ev)
        r.eventos++
      }
      $app.delete(l)
      r.leads++
    }
    for (const c of $app.findRecordsByFilter(
      'conversion_events',
      "fixture=true && empresa='" + idTeste + "' && dedupe_key~'prova-4-006'",
      '',
      50,
      0,
    )) {
      $app.delete(c)
      r.conversoes++
    }
    return e.json(200, { ok: true, apagados: r })
  },
  $apis.requireAuth(),
)
