/// <reference path="../pb_data/types.d.ts" />
/**
 * PROVA TEMPORÁRIA de 30/11/2026 (consultor) — etiquetas nas conversas, UTM →
 * campanha do lead e rodízio por empresa (I-01). Só a empresa TESTE e só
 * registros fixture; apaga tudo o que cria. Roda sozinha uma vez (fase A) e
 * confere a UTM depois que o cron `crm_utm_campanha` passou (fase B).
 * Desliga sozinha às 21:00 UTC de 30/11; depois o arquivo vira stub vazio.
 * Escreve só no log ("prova_3011: PASSA/FALHA ...").
 */
cronAdd('prova_3011', '* * * * *', () => {
  if (Date.now() > Date.parse('2026-11-30T21:00:00Z')) return
  const st = $app.store()
  const fase = st.has('prova_3011_fase') ? String(st.get('prova_3011_fase')) : ''
  if (fase === 'feito' || fase === 'rodando') return
  const BASE = 'https://sistema-marketing-1f51e.shrd03.internal.goskip.dev'
  var passa = 0
  var falha = 0
  function ok(nome, cond, det) {
    if (cond) passa++
    else falha++
    console.log('prova_3011: ' + (cond ? 'PASSA ' : 'FALHA ') + nome + (det ? ' — ' + det : ''))
  }
  function chamar(token, metodo, caminho, corpo, extras) {
    const h = { 'Content-Type': 'application/json' }
    if (token) h['Authorization'] = token
    if (extras) for (const k in extras) h[k] = extras[k]
    var r = null
    try {
      r = $http.send({
        url: BASE + caminho,
        method: metodo,
        headers: h,
        body: corpo !== undefined ? JSON.stringify(corpo) : '',
        timeout: 30,
      })
    } catch (eH) {
      return { status: 0, json: null, erro: String(eH).slice(0, 120) }
    }
    var j = null
    try {
      j = r.json
    } catch (eJ) {}
    return { status: r.statusCode, json: j }
  }
  function token(u) {
    try {
      return u.newAuthToken()
    } catch (e1) {}
    try {
      return $tokens.recordAuthToken($app, u)
    } catch (e2) {}
    return ''
  }
  function um(col, filtro) {
    try {
      const rs = $app.findRecordsByFilter(col, filtro, '', 1, 0)
      return rs.length > 0 ? rs[0] : null
    } catch (e) {
      return null
    }
  }

  // ================= FASE B: conferir a UTM e limpar =================
  if (fase === 'aguardando_utm') {
    const t0 = Number(st.get('prova_3011_t0') || 0)
    if (Date.now() - t0 < 11 * 60000) return
    st.set('prova_3011_fase', 'rodando')
    const ids = st.get('prova_3011_ids') || {}
    try {
      const l1 = $app.findRecordById('crm_leads', ids.u1)
      ok(
        'UTM-1 lead do Google: origem whatsapp → google',
        String(l1.get('origem')) === 'google',
        String(l1.get('origem')),
      )
      ok(
        'UTM-2 campanha gravada',
        String(l1.get('campanha')) === 'moveis-sob-medida-curitiba',
        String(l1.get('campanha')),
      )
      ok(
        'UTM-3 utm_content vira anuncio_id',
        String(l1.get('anuncio_id')) === '777001',
        String(l1.get('anuncio_id')),
      )
      const tg = String(l1.get('tags_origem') || '')
      ok(
        'UTM-4 marca utm e gclid em tags_origem',
        tg.indexOf('utm:google/cpc/') >= 0 && tg.indexOf('gclid:FIXTUREGCLID') >= 0,
        tg,
      )
      const ev = um('crm_lead_events', "lead_id='" + ids.u1 + "' && tipo='nota' && texto~'UTM'")
      ok('UTM-5 nota na trilha do lead', !!ev, ev ? String(ev.get('texto')) : 'sem nota')
      const l2 = $app.findRecordById('crm_leads', ids.u2)
      ok(
        'UTM-6 lead do anúncio da Meta não troca origem nem campanha',
        String(l2.get('origem')) === 'meta' &&
          String(l2.get('campanha')) === '' &&
          String(l2.get('tags_origem') || '').indexOf('utm:google') >= 0,
        String(l2.get('origem')) + ' / ' + String(l2.get('campanha')),
      )
      const l3 = $app.findRecordById('crm_leads', ids.u3)
      ok(
        'UTM-7 site: origem vira site e campanha existente fica',
        String(l3.get('origem')) === 'site' && String(l3.get('campanha')) === 'ja-tinha',
        String(l3.get('origem')) + ' / ' + String(l3.get('campanha')),
      )
      const l4 = $app.findRecordById('crm_leads', ids.u4)
      ok(
        'UTM-8 mensagem sem UTM não mexe no lead',
        String(l4.get('origem')) === 'whatsapp' && String(l4.get('tags_origem') || '') === '',
        String(l4.get('origem')),
      )
    } catch (eB) {
      ok('UTM fase B sem exceção', false, String(eB).slice(0, 160))
    }
    // limpeza da UTM
    var apagados = 0
    try {
      for (const k of ['u1', 'u2', 'u3', 'u4']) {
        const lid = ids[k]
        if (!lid) continue
        for (const col of ['whatsapp_mensagens']) {
          for (const r of $app.findRecordsByFilter(
            col,
            "lead='" + lid + "' && fixture=true",
            '',
            20,
            0,
          )) {
            $app.delete(r)
            apagados++
          }
        }
        for (const r of $app.findRecordsByFilter(
          'crm_lead_events',
          "lead_id='" + lid + "'",
          '',
          50,
          0,
        )) {
          $app.delete(r)
          apagados++
        }
        try {
          const l = $app.findRecordById('crm_leads', lid)
          if (l.get('fixture') === true) {
            $app.delete(l)
            apagados++
          }
        } catch (eL) {}
      }
    } catch (eLimp) {
      ok('limpeza da UTM', false, String(eLimp).slice(0, 160))
    }
    console.log('prova_3011: limpeza UTM apagou ' + apagados + ' registro(s) fixture')
    console.log('prova_3011: RESUMO FASE B ' + passa + ' passa / ' + falha + ' falha')
    st.set('prova_3011_fase', 'feito')
    return
  }
  if (fase !== '') return

  // ================= FASE A =================
  st.set('prova_3011_fase', 'rodando')
  const emails = {
    vendedor: 'vendedor.fixture.fechamento@haisan.com.br',
    gestao: 'gestao.fixture.fechamento@haisan.com.br',
    agencia: 'agencia.fixture.fechamento@haisan.com.br',
    leitor: 'leitor.fixture.fechamento@haisan.com.br',
  }
  const U = {}
  const T = {}
  for (const k in emails) {
    U[k] = um('users', "email='" + emails[k] + "'")
    T[k] = U[k] ? token(U[k]) : ''
  }
  const teste = um('empresas', "apelido='TESTE'")
  const haisan = um('empresas', "apelido='Haisan'")
  const cV1 = um('whatsapp_conversas', "contato_telefone='FIXTURE-V1' && fixture=true")
  const cL1 = um('whatsapp_conversas', "contato_telefone='FIXTURE-L1' && fixture=true")
  ok(
    'pré-condição: elenco, empresas, conversas e tokens',
    !!(
      U.vendedor &&
      U.gestao &&
      U.agencia &&
      U.leitor &&
      teste &&
      haisan &&
      cV1 &&
      cL1 &&
      T.vendedor &&
      T.gestao
    ),
    'tokens=' + (T.vendedor ? 'ok' : 'vazio'),
  )
  if (!(U.vendedor && teste && haisan && cV1 && cL1 && T.vendedor && T.gestao)) {
    st.set('prova_3011_fase', 'feito')
    return
  }
  const etqCriadas = []
  var etqHaisan = null
  try {
    // ---------- etiquetas ----------
    var r = chamar('', 'GET', '/backend/v1/whatsapp/etiquetas')
    ok('E-01 sem login → 401', r.status === 401, String(r.status))
    r = chamar(T.vendedor, 'GET', '/backend/v1/whatsapp/etiquetas')
    ok(
      'E-02 vendedor lê o catálogo da TESTE; marca sim, apaga não',
      r.status === 200 &&
        r.json &&
        r.json.empresa === teste.id &&
        r.json.pode_marcar === true &&
        r.json.pode_gerir === false,
      String(r.status),
    )
    r = chamar(T.vendedor, 'POST', '/backend/v1/whatsapp/etiquetas', {
      acao: 'criar',
      nome: 'PROVA 30/11 Orçamento',
      cor: 'verde',
    })
    const idE = r.json && r.json.id ? String(r.json.id) : ''
    if (idE) etqCriadas.push(idE)
    ok('E-03 vendedor cria etiqueta → 201', r.status === 201 && idE !== '', String(r.status))
    const rec = idE ? um('whatsapp_etiquetas', "id='" + idE + "'") : null
    ok(
      'E-04 etiqueta nasce na TESTE e fixture',
      !!rec && String(rec.get('empresa')) === teste.id && rec.get('fixture') === true,
    )
    r = chamar(T.vendedor, 'POST', '/backend/v1/whatsapp/etiquetas', {
      acao: 'criar',
      nome: 'prova 30/11 orcamento',
    })
    ok(
      'E-05 mesmo nome sem acento/maiúscula devolve a mesma (sem duplicar)',
      r.status === 200 && r.json && r.json.id === idE && r.json.ja_existia === true,
      String(r.status),
    )
    r = chamar(T.vendedor, 'POST', '/backend/v1/whatsapp/etiquetas', { acao: 'criar', nome: '   ' })
    ok('E-06 nome vazio → 422', r.status === 422, String(r.status))
    r = chamar(T.vendedor, 'POST', '/backend/v1/whatsapp/conversas/' + cV1.id + '/etiquetas', {
      etiqueta: idE,
      marcar: true,
    })
    ok(
      'E-07 vendedor marca a conversa dele → 200 com a etiqueta',
      r.status === 200 && r.json && (r.json.etiquetas || []).indexOf(idE) >= 0,
      String(r.status),
    )
    r = chamar(T.vendedor, 'POST', '/backend/v1/whatsapp/conversas/' + cV1.id + '/etiquetas', {
      etiqueta: idE,
      marcar: true,
    })
    const nLig = $app.findRecordsByFilter(
      'whatsapp_conversa_etiquetas',
      "conversa='" + cV1.id + "' && etiqueta='" + idE + "'",
      '',
      10,
      0,
    ).length
    ok('E-08 marcar de novo não duplica', r.status === 200 && nLig === 1, 'ligacoes=' + nLig)
    r = chamar(T.vendedor, 'GET', '/backend/v1/whatsapp/conversas')
    var itV1 = null
    if (r.json && Array.isArray(r.json.itens)) {
      for (const it of r.json.itens) {
        const cs = Array.isArray(it.conversas) ? it.conversas : [it.id]
        if (cs.indexOf(cV1.id) >= 0 || it.id === cV1.id) itV1 = it
      }
    }
    ok(
      'E-09 lista de conversas traz a etiqueta na linha',
      !!itV1 && (itV1.etiquetas || []).indexOf(idE) >= 0,
      itV1 ? JSON.stringify(itV1.etiquetas) : 'linha não veio',
    )
    r = chamar(T.vendedor, 'POST', '/backend/v1/whatsapp/conversas/' + cL1.id + '/etiquetas', {
      etiqueta: idE,
      marcar: true,
    })
    ok(
      'E-10 vendedor não marca conversa de cliente de outro → 403',
      r.status === 403,
      String(r.status),
    )
    r = chamar(T.leitor, 'GET', '/backend/v1/whatsapp/etiquetas')
    ok(
      'E-11 leitor vê o catálogo, sem marcar',
      r.status === 200 &&
        r.json &&
        r.json.pode_marcar === false &&
        (r.json.itens || []).some((x) => x.id === idE),
      String(r.status),
    )
    r = chamar(T.leitor, 'POST', '/backend/v1/whatsapp/conversas/' + cL1.id + '/etiquetas', {
      etiqueta: idE,
      marcar: true,
    })
    ok('E-12 leitor marcando → 403', r.status === 403, String(r.status))
    r = chamar(T.agencia, 'POST', '/backend/v1/whatsapp/etiquetas', {
      acao: 'criar',
      nome: 'PROVA agencia',
    })
    ok('E-13 agência criando → 403', r.status === 403, String(r.status))
    r = chamar(T.agencia, 'POST', '/backend/v1/whatsapp/conversas/' + cV1.id + '/etiquetas', {
      etiqueta: idE,
      marcar: false,
    })
    ok('E-14 agência marcando/tirando → 403', r.status === 403, String(r.status))
    r = chamar(T.vendedor, 'POST', '/backend/v1/whatsapp/etiquetas', { acao: 'apagar', id: idE })
    ok('E-15 vendedor apagando do catálogo → 403', r.status === 403, String(r.status))

    // separação por empresa: etiqueta fixture da Haisan não entra na TESTE
    etqHaisan = new Record($app.findCollectionByNameOrId('whatsapp_etiquetas'))
    etqHaisan.set('empresa', haisan.id)
    etqHaisan.set('nome', 'PROVA 30/11 Haisan')
    etqHaisan.set('nome_chave', 'prova 30/11 haisan')
    etqHaisan.set('cor', 'azul')
    etqHaisan.set('ativa', true)
    etqHaisan.set('fixture', true)
    $app.save(etqHaisan)
    r = chamar(T.vendedor, 'POST', '/backend/v1/whatsapp/conversas/' + cV1.id + '/etiquetas', {
      etiqueta: etqHaisan.id,
      marcar: true,
    })
    ok(
      'E-16 etiqueta de outra empresa na conversa da TESTE → 404',
      r.status === 404,
      String(r.status),
    )
    r = chamar(T.vendedor, 'GET', '/backend/v1/whatsapp/etiquetas')
    ok(
      'E-17 catálogo da TESTE não mostra etiqueta da Haisan',
      r.status === 200 && !(r.json.itens || []).some((x) => x.id === etqHaisan.id),
      String(r.status),
    )
    r = chamar(T.vendedor, 'GET', '/backend/v1/whatsapp/etiquetas', undefined, {
      'X-Empresa': haisan.id,
    })
    ok(
      'E-18 vendedor da TESTE pedindo a Haisan (X-Empresa) → 403',
      r.status === 403,
      String(r.status),
    )
    r = chamar(
      T.vendedor,
      'POST',
      '/backend/v1/whatsapp/conversas/' + cV1.id + '/etiquetas',
      { etiqueta: idE, marcar: true },
      { 'X-Empresa': haisan.id },
    )
    ok('E-19 marcar com X-Empresa da Haisan → 403', r.status === 403, String(r.status))

    r = chamar(T.vendedor, 'POST', '/backend/v1/whatsapp/conversas/' + cV1.id + '/etiquetas', {
      etiqueta: idE,
      marcar: false,
    })
    ok(
      'E-20 vendedor tira a etiqueta → 200 sem ela',
      r.status === 200 && r.json && (r.json.etiquetas || []).indexOf(idE) < 0,
      String(r.status),
    )
    r = chamar(T.gestao, 'POST', '/backend/v1/whatsapp/etiquetas', { acao: 'apagar', id: idE })
    ok('E-21 gestão apaga do catálogo → 200', r.status === 200, String(r.status))
    r = chamar(T.vendedor, 'GET', '/backend/v1/whatsapp/etiquetas')
    ok(
      'E-22 etiqueta apagada some do catálogo',
      r.status === 200 && !(r.json.itens || []).some((x) => x.id === idE),
      String(r.status),
    )
    r = chamar(T.gestao, 'POST', '/backend/v1/whatsapp/conversas/' + cV1.id + '/etiquetas', {
      etiqueta: idE,
      marcar: true,
    })
    ok('E-23 etiqueta apagada não pode ser marcada → 404', r.status === 404, String(r.status))
  } catch (eE) {
    ok('etiquetas sem exceção', false, String(eE).slice(0, 160))
  } finally {
    try {
      for (const id of etqCriadas) {
        for (const l of $app.findRecordsByFilter(
          'whatsapp_conversa_etiquetas',
          "etiqueta='" + id + "'",
          '',
          50,
          0,
        ))
          $app.delete(l)
        try {
          $app.delete($app.findRecordById('whatsapp_etiquetas', id))
        } catch (eD) {}
      }
      if (etqHaisan) $app.delete(etqHaisan)
      for (const e of $app.findRecordsByFilter(
        'whatsapp_etiquetas',
        "fixture=true && nome_chave~'prova'",
        '',
        50,
        0,
      )) {
        for (const l of $app.findRecordsByFilter(
          'whatsapp_conversa_etiquetas',
          "etiqueta='" + e.id + "'",
          '',
          50,
          0,
        ))
          $app.delete(l)
        $app.delete(e)
      }
      console.log('prova_3011: limpeza das etiquetas de prova feita')
    } catch (eLimpE) {
      console.log('prova_3011: FALHA limpeza etiquetas — ' + String(eLimpE).slice(0, 140))
    }
  }

  // ---------- I-01: rodízio só com conexão da mesma empresa ----------
  var cxT = um('whatsapp_conexoes', "vendedor_user='" + U.vendedor.id + "' && fixture=true")
  var leadI = null
  const trs = []
  if (cxT) {
    const antes = { ativo: cxT.get('ativo') === true, empresa: String(cxT.get('empresa') || '') }
    try {
      leadI = new Record($app.findCollectionByNameOrId('crm_leads'))
      leadI.set('nome', 'FIXTURE prova I-01 rodizio')
      leadI.set('status', 'entrada_lead')
      leadI.set('fixture', true)
      leadI.set('empresa', teste.id)
      leadI.set('owner_id', '')
      leadI.set('origem', 'whatsapp')
      $app.save(leadI)
      // a única conexão do vendedor fixture fica LIGADA, mas na Haisan
      cxT.set('empresa', haisan.id)
      cxT.set('ativo', true)
      $app.save(cxT)
      const tr = new Record($app.findCollectionByNameOrId('whatsapp_transferencias'))
      tr.set('lead', leadI.id)
      tr.set('motivo', 'primeiro_contato')
      tr.set('simulacao', true)
      tr.set('fixture', true)
      $app.save(tr)
      trs.push(tr.id)
      const tr2 = $app.findRecordById('whatsapp_transferencias', tr.id)
      ok(
        'I-01a lead da TESTE não vai para vendedor cuja conexão é de outra empresa',
        String(tr2.get('vendedor_user') || '') !== U.vendedor.id &&
          String(tr2.get('estado') || '') === 'concluida',
        'vendedor=' +
          String(tr2.get('vendedor_user') || '(nenhum)') +
          ' estado=' +
          String(tr2.get('estado') || ''),
      )
      // controle: a mesma conexão na TESTE → o vendedor fixture entra no rodízio
      cxT.set('empresa', teste.id)
      $app.save(cxT)
      const tr3 = new Record($app.findCollectionByNameOrId('whatsapp_transferencias'))
      tr3.set('lead', leadI.id)
      tr3.set('motivo', 'primeiro_contato')
      tr3.set('simulacao', true)
      tr3.set('fixture', true)
      $app.save(tr3)
      trs.push(tr3.id)
      const tr4 = $app.findRecordById('whatsapp_transferencias', tr3.id)
      ok(
        'I-01b controle: com a conexão na TESTE o rodízio escolhe um vendedor (simulação)',
        String(tr4.get('vendedor_user') || '') !== '' &&
          String(tr4.get('estado') || '') === 'concluida',
        'vendedor=' +
          (String(tr4.get('vendedor_user') || '') === U.vendedor.id
            ? 'vendedor fixture'
            : String(tr4.get('vendedor_user') || '(nenhum)')),
      )
    } catch (eI) {
      ok('I-01 sem exceção', false, String(eI).slice(0, 160))
    } finally {
      try {
        cxT.set('empresa', antes.empresa)
        cxT.set('ativo', antes.ativo)
        $app.save(cxT)
        for (const id of trs) {
          try {
            $app.delete($app.findRecordById('whatsapp_transferencias', id))
          } catch (eD) {}
        }
        if (leadI) {
          for (const ev of $app.findRecordsByFilter(
            'crm_lead_events',
            "lead_id='" + leadI.id + "'",
            '',
            20,
            0,
          ))
            $app.delete(ev)
          $app.delete(leadI)
        }
        const volta = $app.findRecordById('whatsapp_conexoes', cxT.id)
        ok(
          'I-01 limpeza: conexão fixture voltou como estava',
          (volta.get('ativo') === true) === antes.ativo &&
            String(volta.get('empresa') || '') === antes.empresa,
        )
      } catch (eLI) {
        console.log('prova_3011: FALHA limpeza I-01 — ' + String(eLI).slice(0, 140))
      }
    }
  }

  // ---------- UTM: prepara 4 leads fixture na TESTE (conferência na fase B) ----------
  const ids = {}
  // sobra de rodada anterior (a 1ª rodada parou na mensagem): apaga antes
  try {
    for (const l of $app.findRecordsByFilter(
      'crm_leads',
      "fixture=true && nome~'FIXTURE prova UTM'",
      '',
      20,
      0,
    )) {
      for (const m of $app.findRecordsByFilter(
        'whatsapp_mensagens',
        "lead='" + l.id + "' && fixture=true",
        '',
        20,
        0,
      ))
        $app.delete(m)
      for (const ev of $app.findRecordsByFilter(
        'crm_lead_events',
        "lead_id='" + l.id + "'",
        '',
        50,
        0,
      ))
        $app.delete(ev)
      $app.delete(l)
      console.log('prova_3011: sobra apagada ' + l.id)
    }
  } catch (eSobra) {
    console.log('prova_3011: FALHA limpeza de sobra — ' + String(eSobra).slice(0, 140))
  }
  try {
    const colL = $app.findCollectionByNameOrId('crm_leads')
    const colM = $app.findCollectionByNameOrId('whatsapp_mensagens')
    const casos = [
      [
        'u1',
        'whatsapp',
        '',
        'Olá! Vim pelo anúncio https://haisan.com.br/moveis?utm_source=google&utm_medium=cpc&utm_campaign=moveis-sob-medida-curitiba&utm_content=777001&gclid=FIXTUREGCLID',
      ],
      [
        'u2',
        'meta',
        '',
        'Oi, vi isso aqui https://haisan.com.br/?utm_source=google&utm_medium=cpc&utm_campaign=outra-campanha',
      ],
      [
        'u3',
        'whatsapp',
        'ja-tinha',
        'Olá https://haisan.com.br/contato?utm_source=site&utm_medium=referral&utm_campaign=rodape',
      ],
      ['u4', 'whatsapp', '', 'Bom dia, quero um orçamento'],
    ]
    const agora = new Date().toISOString()
    for (const c of casos) {
      const l = new Record(colL)
      l.set('nome', 'FIXTURE prova UTM ' + c[0])
      l.set('status', 'entrada_lead')
      l.set('fixture', true)
      l.set('empresa', teste.id)
      l.set('owner_id', U.vendedor.id)
      l.set('origem', c[1])
      l.set('campanha', c[2])
      $app.save(l)
      ids[c[0]] = l.id
      const m = new Record(colM)
      if (cxT) m.set('conexao', cxT.id)
      m.set('lead', l.id)
      m.set('contato_telefone', 'FIXTURE-UTM-' + c[0])
      m.set('contato_nome', 'FIXTURE prova UTM')
      m.set('direcao', 'entrada')
      m.set('autor', 'cliente')
      m.set('tipo', 'text')
      m.set('texto', c[3])
      m.set('enviada_em', agora)
      m.set('wa_message_id', 'FIXTURE-UTM-' + c[0] + '-' + String(Date.now()))
      m.set('fixture', true)
      m.set('empresa', teste.id)
      $app.save(m)
    }
    ok('UTM-0 leads e mensagens fixture preparados', Object.keys(ids).length === 4)
  } catch (eU) {
    ok('UTM preparação sem exceção', false, String(eU).slice(0, 160))
  }
  console.log('prova_3011: RESUMO FASE A ' + passa + ' passa / ' + falha + ' falha')
  st.set('prova_3011_ids', ids)
  st.set('prova_3011_t0', Date.now())
  st.set('prova_3011_fase', 'aguardando_utm')
})
