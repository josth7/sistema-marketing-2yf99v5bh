/// <reference path="../pb_data/types.d.ts" />
/**
 * Fixtures do roteiro de regressão do fechamento (SPEC-5-003, 24/11).
 *
 * Todas as rotas: `$apis.requireAuth()` + só a conta gestao.fixture.fechamento.
 * Só agem sobre a empresa TESTE / registros fixture marcados "fx5003" / FX5003.
 * Nenhuma rota envia WhatsApp, e-mail ou conversão; nenhuma chama API externa
 * (as chamadas $http.send vão só ao próprio backend, como fixtures_rotina.js).
 *
 * GET  /backend/v1/fixtures/elenco/regressao/estado      conferência só-leitura (R-02, R-07, sobras)
 * POST /backend/v1/fixtures/elenco/regressao/criterios   cria 2 regras FX5003 na TESTE (aprovada e rascunho)
 * POST /backend/v1/fixtures/elenco/regressao/preflight   { data } nenhuma regra aprovada de fora tem dado nas janelas
 * POST /backend/v1/fixtures/elenco/regressao/grant       { acao: ampliar|restaurar, remover } manage_decisions/manage_alerts da gestão fixture
 * POST /backend/v1/fixtures/elenco/regressao/meta-segredo { acao: inexistente|restaurar, token, conta } (F-01, só TESTE)
 * POST /backend/v1/fixtures/elenco/regressao/whatsapp    { modo: lead|token_errado|desconhecida } (R-06, F-03)
 * POST /backend/v1/fixtures/elenco/regressao/resumo      { evento_id, report_id, conteudo } resumo_relatorio assinado (R-05)
 * POST /backend/v1/fixtures/elenco/regressao/limpar      { fontes, recusas } apaga tudo o que é fx5003
 */

routerAdd(
  'GET',
  '/backend/v1/fixtures/elenco/regressao/estado',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    if (
      String(e.auth.getString('email') || '').toLowerCase() !==
      'gestao.fixture.fechamento@haisan.com.br'
    )
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    const app = $app
    const emp = (ap) => {
      try {
        const es = app.findRecordsByFilter('empresas', "apelido='" + ap + "'", '', 1, 0)
        return es.length > 0 ? es[0] : null
      } catch (x) {
        return null
      }
    }
    const teste = emp('TESTE')
    const haisan = emp('Haisan')
    if (!teste) return e.json(404, { ok: false, erro: 'empresa TESTE não existe' })
    const idT = teste.id
    const idH = haisan ? haisan.id : '466e6h3zvebl0rf'
    const conta = (col, filtro) => {
      try {
        return app.findRecordsByFilter(col, filtro, '', 500, 0).length
      } catch (x) {
        return -1
      }
    }
    const telFx = ['55', '00', '9', '0000', '5003'].join('')
    // R-02: dias com dado da Haisan nos últimos 7 dias fechados (só leitura)
    const r02 = {}
    const hojeBR = new Date(Date.now() - 3 * 3600 * 1000)
    for (const canal of ['meta_ads', 'google_ads']) {
      const dias = []
      const faltam = []
      for (let i = 7; i >= 1; i--) {
        const d = new Date(hojeBR.getTime() - i * 86400000).toISOString().slice(0, 10)
        const n = conta(
          'metricas_diarias',
          "empresa='" +
            idH +
            "' && canal='" +
            canal +
            "' && data >= '" +
            d +
            " 00:00:00' && data <= '" +
            d +
            " 23:59:59.999Z'",
        )
        dias.push({ dia: d, registros: n })
        if (n <= 0) faltam.push(d)
      }
      r02[canal] = { dias: dias, faltam: faltam }
    }
    const fontes = (idE) => {
      const out = []
      try {
        for (const f of app.findRecordsByFilter(
          'fontes_estado',
          "empresa='" + idE + "'",
          '',
          20,
          0,
        ))
          out.push({
            canal: String(f.get('canal') || ''),
            estado: String(f.get('estado') || ''),
            aviso: String(f.get('aviso') || ''),
            ultima_ingestao: String(f.get('ultima_ingestao') || ''),
          })
      } catch (x) {}
      return out
    }
    var gestaoAcoes = null
    var conexao = null
    try {
      const g = app.findRecordsByFilter(
        'users',
        "email='gestao.fixture.fechamento@haisan.com.br'",
        '',
        1,
        0,
      )[0]
      const gr = app.findRecordsByFilter(
        'access_grants',
        "user_id='" + g.id + "' && revoked_at='' && empresa='" + idT + "'",
        '',
        1,
        0,
      )
      if (gr.length > 0) {
        const raw = gr[0].get('actions')
        gestaoAcoes =
          Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number'
            ? JSON.parse(String.fromCharCode.apply(null, raw))
            : typeof raw === 'string'
              ? JSON.parse(raw)
              : raw || []
      }
      const v = app.findRecordsByFilter(
        'users',
        "email='vendedor.fixture.fechamento@haisan.com.br'",
        '',
        1,
        0,
      )[0]
      const cx = app.findRecordsByFilter(
        'whatsapp_conexoes',
        "vendedor_user='" + v.id + "' && fixture=true && papel='vendedor'",
        '',
        1,
        0,
      )
      if (cx.length > 0)
        conexao = {
          ativo: cx[0].getBool('ativo'),
          recusas_token: Number(cx[0].get('recusas_token') || 0),
          empresa_teste: String(cx[0].get('empresa') || '') === idT,
          tem_sessao: String(cx[0].get('session_id') || '') !== '',
          vendedor_id: v.id,
        }
    } catch (x) {}
    return e.json(200, {
      ok: true,
      teste_id: idT,
      haisan_id: idH,
      r02: r02,
      fontes_haisan: fontes(idH),
      fontes_teste: fontes(idT),
      teste_meta_segredo: {
        token: String(teste.get('meta_token_segredo') || ''),
        conta: String(teste.get('meta_conta_segredo') || ''),
      },
      r07: {
        haisan_leads_fixture: conta('crm_leads', "empresa='" + idH + "' && fixture=true"),
        haisan_leads_nome_fixture: conta('crm_leads', "empresa='" + idH + "' && nome~'FIXTURE'"),
        haisan_conversas_fixture: conta(
          'whatsapp_conversas',
          "empresa='" + idH + "' && fixture=true",
        ),
        haisan_metricas_fx5003: conta(
          'metricas_diarias',
          "empresa='" + idH + "' && campanha_id~'fx5003-'",
        ),
        haisan_conversoes_fixture: conta(
          'conversion_events',
          "empresa='" + idH + "' && fixture=true",
        ),
        teste_leads_fixture: conta('crm_leads', "empresa='" + idT + "' && fixture=true"),
      },
      sobras: {
        metricas: conta('metricas_diarias', "campanha_id~'fx5003-'"),
        criterios: conta('alert_criteria', "uuid~'fx5003-'"),
        alertas: conta('alerts', "criterion_uuid~'fx5003-'"),
        decisoes: conta('decisions', "title~'FX5003'"),
        eventos_wa: conta('whatsapp_eventos', "dedupe_key~'fx5003-'"),
        leads: conta('crm_leads', "telefone='" + telFx + "'"),
        conversas: conta('whatsapp_conversas', "contato_telefone='" + telFx + "'"),
      },
      gestao_acoes: gestaoAcoes,
      conexao: conexao,
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/regressao/criterios',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    if (
      String(e.auth.getString('email') || '').toLowerCase() !==
      'gestao.fixture.fechamento@haisan.com.br'
    )
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    const app = $app
    var idT = ''
    try {
      idT = app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)[0].id
    } catch (x) {}
    if (idT === '') return e.json(404, { ok: false, erro: 'empresa TESTE não existe' })
    for (const a of app.findRecordsByFilter('alerts', "criterion_uuid~'fx5003-'", '', 100, 0))
      app.delete(a)
    for (const c of app.findRecordsByFilter('alert_criteria', "uuid~'fx5003-'", '', 100, 0))
      app.delete(c)
    const col = app.findCollectionByNameOrId('alert_criteria')
    const ids = {}
    for (const st of ['approved', 'draft']) {
      const r = new Record(col)
      r.set('uuid', st === 'approved' ? 'fx5003-aprovada' : 'fx5003-rascunho')
      r.set('version', 1)
      r.set('state', st)
      r.set('metric', 'custo_por_resultado')
      r.set('canal', 'google_ads')
      r.set('objetivo', 'vendas')
      r.set('result_type', 'conversoes')
      r.set('natureza', 'pago')
      r.set('direction', 'increase')
      r.set('threshold_pct', 50)
      r.set('min_base', 1)
      r.set('period_kind', 'calendar_half')
      r.set('comparison_mode', 'closed_period_total')
      r.set('responsible_user', e.auth.id)
      r.set('created_by', e.auth.id)
      if (st === 'approved') {
        r.set('approved_by', e.auth.id)
        r.set('approved_at', new Date().toISOString())
      }
      r.set(
        'history',
        JSON.stringify([{ at: new Date().toISOString(), acao: 'fixture_spec_5003' }]),
      )
      r.set('empresa', idT)
      app.save(r)
      ids[st] = r.id
    }
    return e.json(201, { ok: true, aprovada: ids.approved, rascunho: ids.draft })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/regressao/preflight',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    if (
      String(e.auth.getString('email') || '').toLowerCase() !==
      'gestao.fixture.fechamento@haisan.com.br'
    )
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    const app = $app
    const b = e.requestInfo().body || {}
    const hojeRef = String(b.data || '')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(hojeRef))
      return e.json(422, { ok: false, erro: 'data AAAA-MM-DD' })
    // mesmas janelas do tick (alertas.js)
    const pad = (n) => (n < 10 ? '0' + n : '' + n)
    const ultimo = (ano, mes) =>
      new Date(Date.UTC(ano, mes, 1) - 86400000).toISOString().slice(0, 10)
    const mesAnt = (ano, mes) =>
      mes === 1 ? { ano: ano - 1, mes: 12 } : { ano: ano, mes: mes - 1 }
    const ano = Number(hojeRef.slice(0, 4))
    const mes = Number(hojeRef.slice(5, 7))
    const dia = Number(hojeRef.slice(8, 10))
    const janelas = (kind) => {
      if (kind === 'monthly') {
        const a = mesAnt(ano, mes)
        const p = mesAnt(a.ano, a.mes)
        return [
          { inicio: a.ano + '-' + pad(a.mes) + '-01', fim: ultimo(a.ano, a.mes) },
          { inicio: p.ano + '-' + pad(p.mes) + '-01', fim: ultimo(p.ano, p.mes) },
        ]
      }
      const p = mesAnt(ano, mes)
      if (dia >= 16)
        return [
          { inicio: ano + '-' + pad(mes) + '-01', fim: ano + '-' + pad(mes) + '-15' },
          { inicio: p.ano + '-' + pad(p.mes) + '-16', fim: ultimo(p.ano, p.mes) },
        ]
      return [
        { inicio: p.ano + '-' + pad(p.mes) + '-16', fim: ultimo(p.ano, p.mes) },
        { inicio: p.ano + '-' + pad(p.mes) + '-01', fim: p.ano + '-' + pad(p.mes) + '-15' },
      ]
    }
    const aprovados = app.findRecordsByFilter(
      'alert_criteria',
      "state='approved'",
      '-updated',
      50,
      0,
    )
    const conflitos = []
    let nossos = 0
    for (const c of aprovados) {
      if (String(c.get('uuid') || '').indexOf('fx5003-') === 0) {
        nossos++
        continue
      }
      var email = ''
      try {
        email = String(
          app.findRecordById('users', String(c.get('created_by') || '')).get('email') || '',
        )
      } catch (x) {}
      const fonte =
        email.indexOf('criterios.fixture.') === 0 ? 'alertas_fixtures' : 'metricas_diarias'
      // o tick só gera alerta quando as DUAS janelas têm dado (cobertura igual e
      // base > 0): regra de fora com dado numa janela só não é tocada
      const porJanela = []
      for (const j of janelas(String(c.get('period_kind') || ''))) {
        let linhas = 0
        try {
          linhas += app.findRecordsByFilter(
            fonte,
            "data >= '" +
              j.inicio +
              "' && data <= '" +
              j.fim +
              "' && canal='" +
              String(c.get('canal') || '') +
              "' && objetivo='" +
              String(c.get('objetivo') || '') +
              "' && natureza='" +
              String(c.get('natureza') || '') +
              "'",
            '',
            50,
            0,
          ).length
        } catch (x) {}
        porJanela.push(linhas)
      }
      if (porJanela.length === 2 && porJanela[0] > 0 && porJanela[1] > 0)
        conflitos.push({ criterio: c.id, linhas: porJanela })
    }
    return e.json(200, {
      ok: true,
      aprovados: aprovados.length,
      nossos: nossos,
      conflitos: conflitos,
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/regressao/grant',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    if (
      String(e.auth.getString('email') || '').toLowerCase() !==
      'gestao.fixture.fechamento@haisan.com.br'
    )
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    const app = $app
    var idT = ''
    try {
      idT = app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)[0].id
    } catch (x) {}
    const gr = app.findRecordsByFilter(
      'access_grants',
      "user_id='" + e.auth.id + "' && revoked_at='' && empresa='" + idT + "'",
      '',
      1,
      0,
    )
    if (idT === '' || gr.length === 0)
      return e.json(404, { ok: false, erro: 'grant da gestão fixture na TESTE não existe' })
    const g = gr[0]
    const raw = g.get('actions')
    var acts = []
    try {
      acts =
        Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number'
          ? JSON.parse(String.fromCharCode.apply(null, raw))
          : typeof raw === 'string'
            ? JSON.parse(raw)
            : raw || []
    } catch (x) {}
    const PERM = ['manage_decisions', 'manage_alerts']
    const b = e.requestInfo().body || {}
    const mudou = []
    if (b.acao === 'ampliar') {
      for (const p of PERM)
        if (acts.indexOf(p) < 0) {
          acts.push(p)
          mudou.push(p)
        }
    } else if (b.acao === 'restaurar') {
      const rem = Array.isArray(b.remover) ? b.remover : []
      for (const p of rem)
        if (PERM.indexOf(p) >= 0 && acts.indexOf(p) >= 0) {
          acts = acts.filter((x) => x !== p)
          mudou.push(p)
        }
    } else return e.json(422, { ok: false, erro: 'acao: ampliar ou restaurar' })
    g.set('actions', acts)
    app.save(g)
    return e.json(200, { ok: true, mudou: mudou, acoes: acts })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/regressao/meta-segredo',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    if (
      String(e.auth.getString('email') || '').toLowerCase() !==
      'gestao.fixture.fechamento@haisan.com.br'
    )
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    const app = $app
    var t = null
    try {
      t = app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)[0]
    } catch (x) {}
    if (!t) return e.json(404, { ok: false, erro: 'empresa TESTE não existe' })
    const b = e.requestInfo().body || {}
    const antes = {
      token: String(t.get('meta_token_segredo') || ''),
      conta: String(t.get('meta_conta_segredo') || ''),
    }
    if (b.acao === 'inexistente') {
      const nT = 'FX5003_SEGREDO_INEXISTENTE'
      const nC = 'FX5003_CONTA_INEXISTENTE'
      var existe = false
      try {
        existe = String($secrets.get(nT) || '') !== '' || String($secrets.get(nC) || '') !== ''
      } catch (x) {}
      if (existe)
        return e.json(409, { ok: false, erro: 'nome de segredo de teste existe — nada alterado' })
      t.set('meta_token_segredo', nT)
      t.set('meta_conta_segredo', nC)
    } else if (b.acao === 'restaurar') {
      const vT = String(b.token || '')
      const vC = String(b.conta || '')
      if (!/^[A-Z0-9_]{0,120}$/.test(vT) || !/^[A-Z0-9_]{0,120}$/.test(vC))
        return e.json(422, { ok: false, erro: 'nome de segredo inválido' })
      t.set('meta_token_segredo', vT)
      t.set('meta_conta_segredo', vC)
    } else return e.json(422, { ok: false, erro: 'acao: inexistente ou restaurar' })
    app.save(t)
    return e.json(200, {
      ok: true,
      antes: antes,
      agora: {
        token: String(t.get('meta_token_segredo') || ''),
        conta: String(t.get('meta_conta_segredo') || ''),
      },
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/regressao/whatsapp',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    if (
      String(e.auth.getString('email') || '').toLowerCase() !==
      'gestao.fixture.fechamento@haisan.com.br'
    )
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    const app = $app
    var idT = ''
    try {
      idT = app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)[0].id
    } catch (x) {}
    var vend = null
    var cx = null
    try {
      vend = app.findRecordsByFilter(
        'users',
        "email='vendedor.fixture.fechamento@haisan.com.br'",
        '',
        1,
        0,
      )[0]
      cx = app.findRecordsByFilter(
        'whatsapp_conexoes',
        "vendedor_user='" + vend.id + "' && fixture=true && papel='vendedor'",
        '',
        1,
        0,
      )[0]
    } catch (x) {}
    if (!vend || !cx || idT === '' || String(cx.get('empresa') || '') !== idT)
      return e.json(404, { ok: false, erro: 'conexão fixture do vendedor (TESTE) não existe' })
    // a conexão fixture do elenco nasceu sem sessão da D-API: durante a prova
    // recebe uma sessão fictícia fx5003 (a limpeza devolve o campo vazio)
    if (String(cx.get('session_id') || '') === '') {
      cx.set('session_id', 'fx5003-sessao-vendedor')
      app.save(cx)
    }
    const sessao = String(cx.get('session_id') || '')
    const base = 'https://sistema-marketing-1f51e.shrd03.internal.goskip.dev'
    const telFx = ['55', '00', '9', '0000', '5003'].join('')
    const b = e.requestInfo().body || {}
    const modo = String(b.modo || '')
    const ts = String(Date.now())
    const enviar = (token, corpo, fixture) => {
      const h = { 'Content-Type': 'application/json', 'User-Agent': 'Deliverify-Webhook/fx5003' }
      if (fixture) {
        var seg = ''
        try {
          seg = String($secrets.get('FIXTURE_TICK_SECRET') || '')
        } catch (x) {}
        if (seg === '') return { status: 0, erro: 'FIXTURE_TICK_SECRET não configurado' }
        h['X-Fixture-Secret'] = seg
      }
      try {
        const r = $http.send({
          url: base + '/backend/v1/whatsapp/dapi/' + token,
          method: 'POST',
          headers: h,
          body: JSON.stringify(corpo),
          timeout: 20,
        })
        return { status: r.statusCode, resposta: r.json }
      } catch (eH) {
        return { status: 0, erro: String(eH).slice(0, 160) }
      }
    }
    const nEv = (filtro) => {
      try {
        return app.findRecordsByFilter('whatsapp_eventos', filtro, '', 50, 0).length
      } catch (x) {
        return -1
      }
    }
    if (modo === 'token_errado') {
      const antes = Number(cx.get('recusas_token') || 0)
      const ref = 'fx5003-te-' + ts
      const r = enviar(
        'fx5003-token-errado',
        { event: 'messages.received', sessionId: sessao, data: { id: ref } },
        false,
      )
      const cx2 = app.findRecordById('whatsapp_conexoes', cx.id)
      const depois = Number(cx2.get('recusas_token') || 0)
      const gravados = nEv("dedupe_key~'" + ref + "'")
      return e.json(200, {
        ok: true,
        chamada: r,
        recusas_antes: antes,
        recusas_depois: depois,
        eventos_gravados: gravados,
      })
    }
    if (modo === 'desconhecida') {
      const ref = 'fx5003-sd-' + ts
      const r = enviar(
        'x',
        { event: 'messages.received', sessionId: 'fx5003-desconhecida', data: { id: ref } },
        true,
      )
      return e.json(200, {
        ok: true,
        chamada: r,
        log_tecnico: nEv("dedupe_key~'" + ref + "' && resultado='sessao_desconhecida'"),
        mensagens: (() => {
          try {
            return app.findRecordsByFilter(
              'whatsapp_mensagens',
              "wa_message_id='" + ref + "'",
              '',
              5,
              0,
            ).length
          } catch (x) {
            return -1
          }
        })(),
      })
    }
    if (modo === 'lead') {
      if (!cx.getBool('ativo'))
        return e.json(409, {
          ok: false,
          erro: 'ligue a conexão fixture antes (rota elenco/conexao)',
        })
      const ref = 'fx5003-msg-' + ts
      const r = enviar(
        'x',
        {
          event: 'messages.received',
          sessionId: sessao,
          data: {
            id: ref,
            fromMe: false,
            type: 'text',
            message: 'Ola, vi o anuncio (FX5003)',
            timestamp: Math.floor(Date.now() / 1000),
            from: { jid: telFx + '@s.whatsapp.net', name: 'FX5003 Cliente Teste' },
            referral: {
              source_id: 'fx5003-anuncio',
              source_type: 'ad',
              source_url: 'https://www.facebook.com/fx5003',
              headline: 'FX5003 anuncio de teste',
            },
          },
        },
        true,
      )
      var lead = null
      var conversa = null
      try {
        const ls = app.findRecordsByFilter(
          'crm_leads',
          "telefone='" + telFx + "' && fixture=true",
          '',
          1,
          0,
        )
        if (ls.length > 0) lead = ls[0]
        const cs = app.findRecordsByFilter(
          'whatsapp_conversas',
          "contato_telefone='" + telFx + "' && fixture=true",
          '',
          1,
          0,
        )
        if (cs.length > 0) conversa = cs[0]
      } catch (x) {}
      return e.json(200, {
        ok: true,
        chamada: r,
        lead: lead
          ? {
              id: lead.id,
              dono_vendedor_fixture: String(lead.get('owner_id') || '') === vend.id,
              empresa_teste: String(lead.get('empresa') || '') === idT,
              anuncio_id: String(lead.get('anuncio_id') || ''),
              fixture: lead.get('fixture') === true,
              entrada_conexao_fixture: String(lead.get('entrada_whatsapp') || '') === cx.id,
            }
          : null,
        conversa: conversa
          ? {
              id: conversa.id,
              ligada_ao_lead: lead ? String(conversa.get('lead') || '') === lead.id : false,
              conexao_fixture: String(conversa.get('conexao') || '') === cx.id,
              empresa_teste: String(conversa.get('empresa') || '') === idT,
              anuncio_id: String(conversa.get('anuncio_id') || ''),
            }
          : null,
      })
    }
    return e.json(422, { ok: false, erro: 'modo: lead, token_errado ou desconhecida' })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/regressao/resumo',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    if (
      String(e.auth.getString('email') || '').toLowerCase() !==
      'gestao.fixture.fechamento@haisan.com.br'
    )
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    const app = $app
    var idT = ''
    try {
      idT = app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)[0].id
    } catch (x) {}
    const b = e.requestInfo().body || {}
    var ev = null
    var rep = null
    try {
      ev = app.findRecordById('analysis_events', String(b.evento_id || ''))
    } catch (x) {}
    try {
      rep = app.findRecordById('reports', String(b.report_id || ''))
    } catch (x) {}
    if (
      !ev ||
      ev.get('fixture') !== true ||
      idT === '' ||
      String(ev.get('empresa') || '') !== idT ||
      String(ev.get('dedupe_key') || '').indexOf('loop01fx:') !== 0
    )
      return e.json(404, { ok: false, erro: 'evento fixture da TESTE não encontrado' })
    if (
      !rep ||
      String(rep.get('scope') || '') !== 'fixture' ||
      String(rep.get('template_version') || '') !== 'prova-5001'
    )
      return e.json(404, { ok: false, erro: 'relatório fixture de prova não encontrado' })
    let seg = ''
    try {
      seg = String($secrets.get('MAESTRO_SHARED_SECRET') || '')
    } catch (x) {}
    var canal = null
    try {
      const rc = app.findRecordsByFilter('canal_estado', '', '', 1, 0)
      if (rc.length > 0) canal = rc[0]
    } catch (x) {}
    if (!seg && canal) seg = String(canal.get('segredo_teste') || '')
    if (!seg) return e.json(503, { ok: false, erro: 'canal sem segredo configurado' })
    const antes = canal
      ? {
          u: canal.get('ultimo_consumo_em'),
          c: canal.get('ciclos_sem_consumo'),
          a: canal.get('atualizado_em'),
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
        for (const k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ks.push(k)
        ks.sort()
        const p = []
        for (const k of ks) p.push(JSON.stringify(k) + ':' + c(o[k]))
        return '{' + p.join(',') + '}'
      }
      return JSON.stringify(o)
    }
    const corpo = {
      event_id: ev.id,
      tipo: 'resumo_relatorio',
      alvo_ref: rep.id,
      conteudo: String(
        b.conteudo ||
          'TESTE — resumo fixture do relatório (SPEC-5-003). Em uma frase: prova do resumo em revisão.',
      ),
      modelo: 'fixture-maestro-simulado',
      evidencias: [],
    }
    const caminho = '/backend/v1/analises'
    const tsS = String(Math.floor(Date.now() / 1000))
    var out = null
    try {
      const r = $http.send({
        url: 'https://sistema-marketing-1f51e.shrd03.internal.goskip.dev' + caminho,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Maestro-Timestamp': tsS,
          'X-Maestro-Signature': $security.hs256(
            tsS + '.POST.' + caminho + '.' + canon(corpo),
            seg,
          ),
        },
        body: JSON.stringify(corpo),
        timeout: 20,
      })
      out = { status: r.statusCode, resposta: r.json }
    } catch (eH) {
      out = { status: 0, erro: String(eH).slice(0, 160) }
    }
    if (canal && antes) {
      try {
        const c2 = app.findRecordById('canal_estado', canal.id)
        c2.set('ultimo_consumo_em', antes.u)
        c2.set('ciclos_sem_consumo', antes.c)
        c2.set('atualizado_em', antes.a)
        app.save(c2)
      } catch (x) {}
    }
    return e.json(200, { ok: true, r: out })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/regressao/limpar',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    if (
      String(e.auth.getString('email') || '').toLowerCase() !==
      'gestao.fixture.fechamento@haisan.com.br'
    )
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    const app = $app
    var idT = ''
    try {
      idT = app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)[0].id
    } catch (x) {}
    if (idT === '') return e.json(404, { ok: false, erro: 'empresa TESTE não existe' })
    const b = e.requestInfo().body || {}
    const apagados = {}
    const del = (col, filtro, chave) => {
      try {
        for (const r of app.findRecordsByFilter(col, filtro, '', 500, 0)) {
          try {
            app.delete(r)
            apagados[chave] = (apagados[chave] || 0) + 1
          } catch (x) {}
        }
      } catch (x) {}
    }
    const telFx = ['55', '00', '9', '0000', '5003'].join('')
    // so_decisoes: só as decisões FX5003 (antes de apagar a análise a que se ligam)
    if (b.so_decisoes === true) {
      del('decisions', "title~'FX5003' && created_by='" + e.auth.id + "'", 'decisoes')
      return e.json(200, { ok: true, apagados: apagados })
    }
    // so_lead: só o lead/conversa da prova R-06 (as outras provas contam os leads da TESTE)
    if (b.so_lead !== true) {
      del('decisions', "title~'FX5003' && created_by='" + e.auth.id + "'", 'decisoes')
      del('alerts', "criterion_uuid~'fx5003-'", 'alertas')
      del('alert_criteria', "uuid~'fx5003-'", 'criterios')
      del('metricas_diarias', "empresa='" + idT + "' && campanha_id~'fx5003-'", 'metricas')
    }
    del('whatsapp_eventos', "dedupe_key~'fx5003-'", 'eventos_wa')
    // lead da prova R-06 (telefone fictício fx5003, só fixture)
    try {
      for (const l of app.findRecordsByFilter(
        'crm_leads',
        "telefone='" + telFx + "' && fixture=true",
        '',
        20,
        0,
      )) {
        del('crm_lead_events', "lead_id='" + l.id + "'", 'eventos_lead')
        del('conversion_events', "lead_id='" + l.id + "'", 'conversoes')
        del('precisa_acao', "lead_id='" + l.id + "'", 'precisa_acao')
      }
      for (const c of app.findRecordsByFilter(
        'whatsapp_conversas',
        "contato_telefone='" + telFx + "' && fixture=true",
        '',
        20,
        0,
      )) {
        del('whatsapp_sinais', "conversa='" + c.id + "'", 'sinais')
        del('whatsapp_observacoes', "conversa='" + c.id + "'", 'observacoes')
      }
    } catch (x) {}
    del('whatsapp_mensagens', "contato_telefone='" + telFx + "' && fixture=true", 'mensagens')
    del('whatsapp_envios', "destino_telefone='" + telFx + "' && fixture=true", 'envios')
    del('whatsapp_conversas', "contato_telefone='" + telFx + "' && fixture=true", 'conversas')
    del('crm_leads', "telefone='" + telFx + "' && fixture=true", 'leads')
    del('opt_out', "telefone='" + telFx + "' && fixture=true", 'opt_out')
    // itens de caixa dos resumos de prova (eventos loop01fx da TESTE)
    try {
      for (const ev of app.findRecordsByFilter(
        'analysis_events',
        "dedupe_key~'loop01fx:' && fixture=true && empresa='" + idT + "'",
        '',
        100,
        0,
      ))
        for (const s of app.findRecordsByFilter(
          'report_ai_summaries',
          "event_id='" + ev.id + "'",
          '',
          20,
          0,
        ))
          del('inbox_items', "dedupe_key~'" + s.id + "'", 'caixa')
    } catch (x) {}
    // fontes da TESTE como estavam antes da prova
    if (Array.isArray(b.fontes)) {
      for (const canal of ['meta_ads', 'google_ads']) {
        const antes = b.fontes.find((f) => f && f.canal === canal)
        try {
          const ex = app.findRecordsByFilter(
            'fontes_estado',
            "empresa='" + idT + "' && canal='" + canal + "'",
            '',
            5,
            0,
          )
          if (!antes) {
            for (const r of ex) {
              app.delete(r)
              apagados.fontes = (apagados.fontes || 0) + 1
            }
          } else if (ex.length > 0) {
            ex[0].set('estado', String(antes.estado || ''))
            ex[0].set('aviso', String(antes.aviso || ''))
            ex[0].set('ultima_ingestao', String(antes.ultima_ingestao || ''))
            app.save(ex[0])
            apagados.fontes_restauradas = (apagados.fontes_restauradas || 0) + 1
          }
        } catch (x) {}
      }
    }
    if (typeof b.recusas === 'number') {
      try {
        const v = app.findRecordsByFilter(
          'users',
          "email='vendedor.fixture.fechamento@haisan.com.br'",
          '',
          1,
          0,
        )[0]
        const cx = app.findRecordsByFilter(
          'whatsapp_conexoes',
          "vendedor_user='" + v.id + "' && fixture=true && papel='vendedor'",
          '',
          1,
          0,
        )[0]
        cx.set('recusas_token', b.recusas)
        if (String(cx.get('session_id') || '').indexOf('fx5003-') === 0) cx.set('session_id', '')
        app.save(cx)
        apagados.recusas_restauradas = 1
      } catch (x) {}
    }
    return e.json(200, { ok: true, apagados: apagados })
  },
  $apis.requireAuth(),
)
