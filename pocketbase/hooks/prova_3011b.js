/// <reference path="../pb_data/types.d.ts" />
/**
 * PROVA TEMPORÁRIA de 30/11/2026 (consultor) — aviso escalonado quando o
 * vendedor não atende (wa_aviso_escalonamento.js). Só a empresa TESTE e só
 * registros fixture (telefones falsos 5500000000002/3, que não existem); apaga
 * tudo o que cria e devolve a conexão fixture do vendedor como estava.
 * Fase A prepara e testa as rotas; fase B (9 min depois) confere o cron.
 * Desliga sozinha às 21:00 UTC de 30/11; depois o arquivo vira stub.
 */
cronAdd('prova_3011b', '* * * * *', () => {
  if (Date.now() > Date.parse('2026-11-30T21:00:00Z')) return
  const st = $app.store()
  const fase = st.has('prova_3011b_fase') ? String(st.get('prova_3011b_fase')) : ''
  if (fase === 'feito' || fase === 'rodando') return
  const BASE = 'https://sistema-marketing-1f51e.shrd03.internal.goskip.dev'
  var passa = 0
  var falha = 0
  function ok(nome, cond, det) {
    if (cond) passa++
    else falha++
    console.log('prova_3011b: ' + (cond ? 'PASSA ' : 'FALHA ') + nome + (det ? ' — ' + det : ''))
  }
  function chamar(token, metodo, caminho, corpo, extras) {
    const h = { 'Content-Type': 'application/json' }
    if (token) h['Authorization'] = token
    if (extras) for (const k in extras) h[k] = extras[k]
    try {
      const r = $http.send({
        url: BASE + caminho,
        method: metodo,
        headers: h,
        body: corpo !== undefined ? JSON.stringify(corpo) : '',
        timeout: 30,
      })
      var j = null
      try {
        j = r.json
      } catch (eJ) {}
      return { status: r.statusCode, json: j }
    } catch (eH) {
      return { status: 0, json: null }
    }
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
  const FALSOS = ['5500000000002', '5500000000003']

  function limpar(ids) {
    var n = 0
    try {
      for (const lid of [ids.l1, ids.l2]) {
        if (!lid) continue
        for (const col of [
          'aviso_escalonamentos',
          'whatsapp_envios',
          'whatsapp_transferencias',
          'precisa_acao',
        ]) {
          try {
            for (const r of $app.findRecordsByFilter(col, "lead='" + lid + "'", '', 50, 0)) {
              if (col !== 'aviso_escalonamentos' && r.get('fixture') !== true) continue
              $app.delete(r)
              n++
            }
          } catch (eC) {}
        }
        for (const r of $app.findRecordsByFilter(
          'crm_lead_events',
          "lead_id='" + lid + "'",
          '',
          100,
          0,
        )) {
          $app.delete(r)
          n++
        }
      }
      for (const tel of FALSOS) {
        for (const col of ['whatsapp_mensagens', 'whatsapp_envios']) {
          try {
            for (const r of $app.findRecordsByFilter(
              col,
              "fixture=true && (contato_telefone='" + tel + "' || destino_telefone='" + tel + "')",
              '',
              50,
              0,
            )) {
              $app.delete(r)
              n++
            }
          } catch (eM) {
            try {
              const campo = col === 'whatsapp_envios' ? 'destino_telefone' : 'contato_telefone'
              for (const r of $app.findRecordsByFilter(
                col,
                'fixture=true && ' + campo + "='" + tel + "'",
                '',
                50,
                0,
              )) {
                $app.delete(r)
                n++
              }
            } catch (eM2) {}
          }
        }
        try {
          for (const c of $app.findRecordsByFilter(
            'whatsapp_conversas',
            "fixture=true && contato_telefone='" + tel + "'",
            '',
            20,
            0,
          )) {
            try {
              for (const s of $app.findRecordsByFilter(
                'whatsapp_sinais',
                "conversa='" + c.id + "'",
                '',
                20,
                0,
              ))
                $app.delete(s)
            } catch (eS) {}
            $app.delete(c)
            n++
          }
        } catch (eCv) {}
      }
      for (const lid of [ids.l1, ids.l2]) {
        if (!lid) continue
        try {
          const l = $app.findRecordById('crm_leads', lid)
          if (l.get('fixture') === true) {
            $app.delete(l)
            n++
          }
        } catch (eL) {}
      }
      if (ids.teste) {
        for (const c of $app.findRecordsByFilter(
          'aviso_escalonamento_config',
          "empresa='" + ids.teste + "' && fixture=true",
          '',
          5,
          0,
        )) {
          $app.delete(c)
          n++
        }
      }
      if (ids.cx) {
        const cx = $app.findRecordById('whatsapp_conexoes', ids.cx)
        cx.set('ativo', ids.cx_ativo === true)
        cx.set('empresa', String(ids.cx_empresa || ''))
        cx.set('numero', String(ids.cx_numero || ''))
        $app.save(cx)
      }
    } catch (eLimp) {
      console.log('prova_3011b: FALHA limpeza — ' + String(eLimp).slice(0, 140))
    }
    return n
  }

  // ================= FASE B =================
  if (fase === 'aguardando') {
    const t0 = Number(st.get('prova_3011b_t0') || 0)
    if (Date.now() - t0 < 9 * 60000) return
    st.set('prova_3011b_fase', 'rodando')
    const ids = st.get('prova_3011b_ids') || {}
    try {
      const T = {}
      for (const k of ['vendedor', 'gestao']) {
        const u = um('users', "email='" + k + ".fixture.fechamento@haisan.com.br'")
        T[k] = u ? token(u) : ''
      }
      const e1 = um('aviso_escalonamentos', "lead='" + ids.l1 + "'")
      ok(
        'B-01 escalonamento do cliente sem resposta chegou à gestão',
        !!e1 && String(e1.get('etapa')) === 'gestao',
        e1 ? String(e1.get('etapa')) : 'não criado',
      )
      ok(
        'B-02 segundo aviso ao vendedor registrado',
        !!e1 && String(e1.get('segundo_alerta_em') || '') !== '',
        e1 ? 'estado=' + String(e1.get('segundo_alerta_estado')) : '',
      )
      const env2 = e1 ? um('whatsapp_envios', "dedupe_key='escala2|" + e1.id + "'") : null
      const est2 = e1 ? String(e1.get('segundo_alerta_estado') || '') : ''
      ok(
        'B-03 segundo aviso na fila da central (motivo aviso_vendedor, fixture, para o número do vendedor) ou motivo registrado',
        (!!env2 &&
          String(env2.get('motivo')) === 'aviso_vendedor' &&
          env2.get('fixture') === true &&
          String(env2.get('destino_telefone')) === '5500000000001' &&
          String(env2.get('empresa')) === ids.teste) ||
          (!env2 && (est2 === 'sem_central' || est2 === 'sem_numero')),
        env2
          ? 'envio ' + String(env2.get('estado')) + ' modo=' + String(env2.get('modo'))
          : 'sem envio: ' + est2,
      )
      ok(
        'B-04 aviso à gestão registrado (gestão fixture sem número → só na tela)',
        !!e1 && String(e1.get('gestao_estado') || '').indexOf('sem_numero') >= 0,
        e1 ? String(e1.get('gestao_estado')) : '',
      )
      const ev = um('crm_lead_events', "lead_id='" + ids.l1 + "' && texto~'Segundo aviso'")
      ok('B-05 nota do segundo aviso na trilha do lead', !!ev)
      var r = chamar(T.gestao, 'GET', '/backend/v1/gestao/sem-atendimento')
      const temNaLista =
        r.json && Array.isArray(r.json.itens) && r.json.itens.some((x) => x.lead === ids.l1)
      ok(
        'B-06 gestão vê o cliente em "Sem atendimento no prazo"',
        r.status === 200 && temNaLista,
        String(r.status),
      )
      r = chamar(T.vendedor, 'GET', '/backend/v1/gestao/sem-atendimento')
      ok('B-07 vendedor não vê a lista da gestão → 403', r.status === 403, String(r.status))
      const e2 = um('aviso_escalonamentos', "lead='" + ids.l2 + "'")
      ok(
        'B-08 cliente respondido pelo vendedor fica "atendido" sem aviso',
        !!e2 &&
          String(e2.get('etapa')) === 'atendido' &&
          !um('whatsapp_envios', "dedupe_key='escala2|" + (e2 ? e2.id : 'x') + "'"),
        e2 ? String(e2.get('etapa')) + ' / ' + String(e2.get('motivo_fim')) : 'não criado',
      )
      if (e1) {
        r = chamar(T.vendedor, 'POST', '/backend/v1/gestao/sem-atendimento/' + e1.id + '/resolver')
        ok('B-09 vendedor marcando resolvido → 403', r.status === 403, String(r.status))
        r = chamar(T.gestao, 'POST', '/backend/v1/gestao/sem-atendimento/' + e1.id + '/resolver')
        ok('B-10 gestão marca resolvido → 200', r.status === 200, String(r.status))
        r = chamar(T.gestao, 'GET', '/backend/v1/gestao/sem-atendimento')
        ok(
          'B-11 resolvido sai da lista',
          r.status === 200 && !(r.json.itens || []).some((x) => x.lead === ids.l1),
        )
      }
      var nH = -1
      try {
        nH = $app.findRecordsByFilter(
          'aviso_escalonamentos',
          "empresa='" + ids.haisan + "'",
          '',
          10,
          0,
        ).length
      } catch (eH) {}
      ok('B-12 nada criado na Haisan (desligado lá)', nH === 0, 'escalonamentos Haisan=' + nH)
    } catch (eB) {
      ok('fase B sem exceção', false, String(eB).slice(0, 160))
    }
    const n = limpar(ids)
    const cxV = ids.cx ? $app.findRecordById('whatsapp_conexoes', ids.cx) : null
    ok(
      'B-13 limpeza: conexão fixture do vendedor voltou como estava',
      !cxV ||
        ((cxV.get('ativo') === true) === (ids.cx_ativo === true) &&
          String(cxV.get('empresa') || '') === String(ids.cx_empresa || '')),
      'apagados=' + n,
    )
    console.log('prova_3011b: RESUMO FASE B ' + passa + ' passa / ' + falha + ' falha')
    st.set('prova_3011b_fase', 'feito')
    return
  }
  if (fase !== '') return

  // ================= FASE A =================
  st.set('prova_3011b_fase', 'rodando')
  const U = {}
  const T = {}
  for (const k of ['vendedor', 'gestao', 'agencia', 'leitor']) {
    U[k] = um('users', "email='" + k + ".fixture.fechamento@haisan.com.br'")
    T[k] = U[k] ? token(U[k]) : ''
  }
  const teste = um('empresas', "apelido='TESTE'")
  const haisan = um('empresas', "apelido='Haisan'")
  const cx = U.vendedor
    ? um('whatsapp_conexoes', "vendedor_user='" + U.vendedor.id + "' && fixture=true")
    : null
  if (!(U.vendedor && U.gestao && teste && haisan && cx && T.gestao && T.vendedor)) {
    ok('pré-condição', false, 'elenco/empresas/conexão/tokens')
    st.set('prova_3011b_fase', 'feito')
    return
  }
  const ids = {
    teste: teste.id,
    haisan: haisan.id,
    cx: cx.id,
    cx_ativo: cx.get('ativo') === true,
    cx_empresa: String(cx.get('empresa') || ''),
    cx_numero: String(cx.get('numero') || ''),
  }
  try {
    // sobra de rodada anterior
    for (const l of $app.findRecordsByFilter(
      'crm_leads',
      "fixture=true && nome~'FIXTURE prova escalonamento'",
      '',
      10,
      0,
    )) {
      limpar({ l1: l.id })
    }
    const cen = um('whatsapp_conexoes', "papel='central' && ativo=true && fixture=true")
    console.log(
      'prova_3011b: central fixture ' +
        (cen
          ? 'existe, empresa=' +
            (String(cen.get('empresa') || '') === teste.id
              ? 'TESTE'
              : String(cen.get('empresa') || '') === ''
                ? '(vazia)'
                : 'outra')
          : 'NÃO existe'),
    )

    var r = chamar(T.vendedor, 'GET', '/backend/v1/admin/escalonamento')
    ok('C-01 vendedor na configuração → 403', r.status === 403, String(r.status))
    r = chamar(T.agencia, 'GET', '/backend/v1/admin/escalonamento')
    ok('C-02 agência na configuração → 403', r.status === 403, String(r.status))
    r = chamar(T.leitor, 'GET', '/backend/v1/admin/escalonamento')
    ok('C-03 leitor na configuração → 403', r.status === 403, String(r.status))
    r = chamar(T.gestao, 'GET', '/backend/v1/admin/escalonamento')
    ok(
      'C-04 gestão lê: nasce DESLIGADO e lista a gestão da TESTE',
      r.status === 200 &&
        r.json &&
        r.json.config.ativo === false &&
        r.json.config.existe === false &&
        (r.json.pessoas || []).some((p) => p.id === U.gestao.id),
      String(r.status),
    )
    r = chamar(T.gestao, 'POST', '/backend/v1/admin/escalonamento', {
      ativo: true,
      minutos_segundo_alerta: 0,
      minutos_gestao: 5,
      destinatarios: [],
    })
    ok('C-05 minutos inválidos → 422', r.status === 422, String(r.status))
    const gH = um(
      'access_grants',
      "empresa='" + haisan.id + "' && role='vendedor' && revoked_at=''",
    )
    if (gH) {
      r = chamar(T.gestao, 'POST', '/backend/v1/admin/escalonamento', {
        ativo: true,
        minutos_segundo_alerta: 1,
        minutos_gestao: 1,
        destinatarios: [String(gH.get('user_id'))],
      })
      ok('C-06 destinatário de outra empresa (Haisan) → 422', r.status === 422, String(r.status))
    }
    r = chamar(T.gestao, 'GET', '/backend/v1/admin/escalonamento', undefined, {
      'X-Empresa': haisan.id,
    })
    ok('C-07 gestão da TESTE pedindo a Haisan → 403', r.status === 403, String(r.status))
    r = chamar(T.vendedor, 'POST', '/backend/v1/admin/escalonamento', {
      ativo: true,
      minutos_segundo_alerta: 1,
      minutos_gestao: 1,
      destinatarios: [],
    })
    ok('C-08 vendedor ligando → 403', r.status === 403, String(r.status))
    r = chamar(T.gestao, 'POST', '/backend/v1/admin/escalonamento', {
      ativo: true,
      minutos_segundo_alerta: 1,
      minutos_gestao: 1,
      destinatarios: [U.gestao.id],
      so_horario: false,
    })
    ok(
      'C-09 gestão liga com 1 e 1 minuto → 200 e marca ligado_em',
      r.status === 200 && r.json && r.json.ativo === true && String(r.json.ligado_em || '') !== '',
      String(r.status),
    )
    var nCfgH = -1
    try {
      nCfgH = $app.findRecordsByFilter(
        'aviso_escalonamento_config',
        "empresa='" + haisan.id + "'",
        '',
        5,
        0,
      ).length
    } catch (eCH) {}
    ok('C-10 Haisan sem configuração (desligado)', nCfgH === 0, 'linhas=' + nCfgH)

    // conexão fixture do vendedor ligada na TESTE com número falso (volta no fim)
    cx.set('ativo', true)
    cx.set('empresa', teste.id)
    cx.set('numero', '5500000000001')
    $app.save(cx)

    const colL = $app.findCollectionByNameOrId('crm_leads')
    const colT = $app.findCollectionByNameOrId('whatsapp_transferencias')
    for (const k of ['l1', 'l2']) {
      const l = new Record(colL)
      l.set('nome', 'FIXTURE prova escalonamento ' + k.toUpperCase())
      l.set('telefone', k === 'l1' ? FALSOS[0] : FALSOS[1])
      l.set('status', 'entrada_lead')
      l.set('origem', 'whatsapp')
      l.set('fixture', true)
      l.set('empresa', teste.id)
      l.set('owner_id', '')
      $app.save(l)
      ids[k] = l.id
      const t = new Record(colT)
      t.set('lead', l.id)
      t.set('motivo', 'primeiro_contato')
      t.set('simulacao', false)
      t.set('fixture', true)
      $app.save(t)
      const t2 = $app.findRecordById('whatsapp_transferencias', t.id)
      ok(
        'A-' + k + ' cliente passado a um vendedor pelo rodízio',
        String(t2.get('vendedor_user') || '') !== '',
        'estado=' +
          String(t2.get('estado')) +
          ' vendedor=' +
          (String(t2.get('vendedor_user')) === U.vendedor.id
            ? 'vendedor fixture'
            : String(t2.get('vendedor_user') || '(nenhum)')),
      )
    }
    // L2: o vendedor responde o cliente logo depois (deve virar "atendido")
    const m = new Record($app.findCollectionByNameOrId('whatsapp_mensagens'))
    m.set('conexao', cx.id)
    m.set('lead', ids.l2)
    m.set('contato_telefone', FALSOS[1])
    m.set('contato_nome', 'FIXTURE prova escalonamento')
    m.set('direcao', 'saida')
    m.set('autor', 'vendedor')
    m.set('tipo', 'text')
    m.set('texto', 'FIXTURE resposta do vendedor')
    m.set('enviada_em', new Date().toISOString())
    m.set('wa_message_id', 'FIXTURE-ESC-L2-' + String(Date.now()))
    m.set('fixture', true)
    m.set('empresa', teste.id)
    $app.save(m)
  } catch (eA) {
    ok('fase A sem exceção', false, String(eA).slice(0, 160))
  }
  console.log('prova_3011b: RESUMO FASE A ' + passa + ' passa / ' + falha + ' falha')
  st.set('prova_3011b_ids', ids)
  st.set('prova_3011b_t0', Date.now())
  st.set('prova_3011b_fase', 'aguardando')
})
