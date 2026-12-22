/**
 * Hooks do servidor (Skip Cloud) — job de ingestão (tasks ea514702 + 116061e0).
 *
 * Rota: POST /backend/v1/ingest?fonte=meta_ads|google_ads
 *
 * Contrato E-10/E-11 (06_notas/contrato-meta.md):
 * - Meta lida DIRETO pela Graph API v26.0 com token de usuário do sistema
 *   (segredos META_ACCESS_TOKEN + META_ACCOUNT_ID, gravados pela Haisan).
 * - Insights no NÓ DA CONTA (act_<id>/insights com level=campaign, time_increment=1);
 *   insights como campo de outro objeto gera erro #100 (visto 02/10).
 * - RN-09: conferência de permissões via GET me/permissions (só nomes, sem token).
 * - Google segue no Composio do Maestro (E-12): NENHUMA credencial GOOGLE_* no
 *   Skip — o Google não é chamado daqui; o Maestro lê pelo conector e envia o
 *   lote no corpo da rota (POST /backend/v1/ingest?fonte=google_ads).
 * - Erro 10/200 ("API access blocked") → parar fonte, registrar código + fbtrace_id,
 *   acionar consultoria, sem reconectar em série (contrato §5).
 * - RN-06/07: falha NUNCA zera nem apaga dados; última ingestão só avança em sucesso.
 * - JSVM: toda a lógica INLINE no callback; $http.send (não $http.fetch — não existe);
 *   res.statusCode (não res.status()); res.json (não res.body()).
 */

routerAdd('POST', '/backend/v1/ingest', (e) => {
  const fonte = e.request.url.query().get('fonte') || ''
  if (fonte !== 'meta_ads' && fonte !== 'google_ads') {
    return e.json(400, { ok: false, erro: 'fonte inválida: use meta_ads ou google_ads' })
  }

  // ================= EMPRESA (17/11) =================
  // O sistema atende MAIS DE UMA EMPRESA. A ingestão nasceu quando só existia a
  // Haisan e gravava tudo sem `empresa` — com o Google da GOO7 conectado pelo
  // HURIEL, o dado dela entraria misturado com o da Haisan.
  //
  // Ordem de resolução (a primeira que existir):
  //   1. `empresa` no corpo ou na query (o Maestro/HURIEL manda o id);
  //   2. segredo EMPRESA_GOOGLE_ADS / EMPRESA_META_ADS (empresa padrão da fonte);
  //   3. a empresa mais antiga do sistema (Haisan) — comportamento antigo.
  var idEmpresaIngest = ''
  try {
    idEmpresaIngest = String(e.request.url.query().get('empresa') || '')
  } catch (eQ) {}
  if (idEmpresaIngest === '') {
    try {
      var corpoTmp = e.requestInfo().body || {}
      if (corpoTmp && corpoTmp.empresa) idEmpresaIngest = String(corpoTmp.empresa)
    } catch (eB) {}
  }
  // ---- GOOGLE: a CONTA manda (17/11) ----
  // O Google tem uma conta por empresa. Identificar pela conta é o caminho
  // seguro: o Maestro já manda `conta_id` no corpo, então o dado da Haisan
  // continua indo para a Haisan MESMO com o segredo apontando o GOO7.
  // Sem isso, a primeira carga da Haisan cairia no GOO7 — um erro que eu mesmo
  // criaria ao configurar o segredo para o GOO7.
  if (idEmpresaIngest === '' && fonte === 'google_ads') {
    var contaIn = ''
    try {
      const cTmp = e.requestInfo().body || {}
      contaIn = String(cTmp.conta_id || '').replace(/[^0-9]/g, '')
    } catch (eC) {}
    if (contaIn !== '') {
      // procura a empresa que já tem essa conta nas métricas
      try {
        const dona = e.app.findRecordsByFilter(
          'metricas_diarias',
          "canal='google_ads' && conta_id='" + contaIn + "' && empresa!=''",
          '',
          1,
          0,
        )
        if (dona.length > 0) idEmpresaIngest = String(dona[0].get('empresa') || '')
      } catch (eD) {}
    }
  }
  // mapa fixo das contas conhecidas (quando ainda não há métrica da conta)
  if (idEmpresaIngest === '' && fonte === 'google_ads') {
    try {
      const contaM = String(
        (function () {
          try {
            return String((e.requestInfo().body || {}).conta_id || '').replace(/[^0-9]/g, '')
          } catch (eX) {
            return ''
          }
        })(),
      )
      const mapa = String($secrets.get('MAPA_CONTA_EMPRESA') || '')
      // formato: "9624533125=466e6h3zvebl0rf,1234567890=78b71rygx3rtnwg"
      if (mapa !== '' && contaM !== '') {
        for (const par of mapa.split(',')) {
          const kv = par.split('=')
          if (kv.length === 2 && kv[0].trim() === contaM) idEmpresaIngest = kv[1].trim()
        }
      }
    } catch (eM) {}
  }
  if (idEmpresaIngest === '') {
    try {
      idEmpresaIngest = String(
        $secrets.get(fonte === 'google_ads' ? 'EMPRESA_GOOGLE_ADS' : 'EMPRESA_META_ADS') || '',
      )
    } catch (eS) {}
  }
  if (idEmpresaIngest === '') {
    try {
      // mais antiga = a primeira criada (Haisan), como era antes
      const esPad = e.app.findRecordsByFilter('empresas', '', 'created', 1, 0)
      if (esPad.length > 0) idEmpresaIngest = esPad[0].id
    } catch (eE2) {}
  }
  if (idEmpresaIngest !== '') {
    // confere se a empresa existe: gravar id inválido suja o painel
    try {
      e.app.findRecordById('empresas', idEmpresaIngest)
    } catch (eVal) {
      console.log('ingest: empresa invalida -> ' + idEmpresaIngest)
      idEmpresaIngest = ''
    }
  }
  console.log('ingest: fonte=' + fonte + ' empresa=' + (idEmpresaIngest || '(nenhuma)'))

  // ---- atualiza fontes_estado (inline, RN-07) ----
  // estado: conectado | erro_autenticacao | erro_api | indisponivel
  function gravarEstado(app, canal, estado, aviso, sucesso) {
    try {
      const colE = app.findCollectionByNameOrId('fontes_estado')
      // por EMPRESA: o estado da fonte do GOO7 não pode sobrescrever o da Haisan
      const exE = app.findRecordsByFilter(
        colE,
        "canal='" +
          canal +
          "'" +
          (idEmpresaIngest !== '' ? " && empresa='" + idEmpresaIngest + "'" : ''),
        '',
        1,
        0,
      )
      let recE
      if (exE && exE.length > 0) {
        recE = app.findRecordById(colE, exE[0].id)
      } else {
        recE = new Record(colE)
        recE.set('canal', canal)
        if (idEmpresaIngest !== '') {
          try {
            recE.set('empresa', idEmpresaIngest)
          } catch (eEmpE) {}
        }
      }
      recE.set('estado', estado)
      recE.set('aviso', aviso || '')
      if (sucesso) recE.set('ultima_ingestao', new Date().toISOString())
      app.save(recE)
    } catch (errE) {
      console.log('falha ao atualizar estado: ' + String(errE).slice(0, 120))
    }
  }

  // ---- segredos por fonte (nomes fixos do contrato) ----
  let token = ''
  let conta = ''
  if (fonte === 'meta_ads') {
    // ===== META POR EMPRESA (17/11, item 6 do dono) =====
    // Antes o segredo era de NOME FIXO: impossível ter a Meta da Haisan e a da
    // GOO7 ao mesmo tempo — a segunda sobrescrevia a primeira. Agora a empresa
    // guarda o NOME do segredo dela (`meta_token_segredo` /
    // `meta_conta_segredo`), e a leitura resolve nesta ordem:
    //   1. nome guardado na empresa escolhida;
    //   2. segredo fixo antigo (META_ACCESS_TOKEN / META_ACCOUNT_ID);
    //   3. erro claro dizendo qual nome falta.
    var idEmpMeta = idEmpresaIngest
    if (idEmpMeta === '') {
      try {
        const cTmpM = e.requestInfo().body || {}
        if (cTmpM.empresa) idEmpMeta = String(cTmpM.empresa)
      } catch (eBm) {}
    }
    if (idEmpMeta === '') {
      try {
        const esM = e.app.findRecordsByFilter('empresas', 'ativa=true', 'created', 1, 0)
        if (esM.length > 0) idEmpMeta = esM[0].id
      } catch (eEm) {}
    }

    var nomeToken = ''
    var nomeConta = ''
    if (idEmpMeta !== '') {
      try {
        const empM = e.app.findRecordById('empresas', idEmpMeta)
        nomeToken = String(empM.get('meta_token_segredo') || '')
        nomeConta = String(empM.get('meta_conta_segredo') || '')
      } catch (eEmpM) {}
    }

    // 1. nome guardado na empresa
    if (nomeToken !== '') {
      try {
        token = $secrets.get(nomeToken) || ''
      } catch (eT1) {}
    }
    if (nomeConta !== '') {
      try {
        conta = $secrets.get(nomeConta) || ''
      } catch (eC1) {}
    }
    // 2. segredo fixo antigo (Haisan continua funcionando sem migrar) — SÓ quando
    // a empresa não guarda nome. DEFEITO CORRIGIDO (SPEC-5-003, F-01, 24/11): com
    // um nome guardado que não existe no cofre, a leitura caía no segredo fixo da
    // Haisan e lia a conta da Haisan em nome de outra empresa. Agora para com
    // erro legível dizendo qual nome falta.
    if (token === '' && nomeToken === '') {
      try {
        token = $secrets.get('META_ACCESS_TOKEN') || ''
      } catch (eT2) {}
    }
    if (conta === '' && nomeConta === '') {
      try {
        conta = $secrets.get('META_ACCOUNT_ID') || ''
      } catch (eC2) {}
    }
    conta = conta.replace(/^act_/i, '') // normaliza (contrato: aceita com ou sem act_)
    if (!token || !conta) {
      gravarEstado(
        e.app,
        fonte,
        'indisponivel',
        'segredo ' +
          (token ? nomeConta || 'META_ACCOUNT_ID' : nomeToken || 'META_ACCESS_TOKEN') +
          ' não cadastrado',
        false,
      )
      return e.json(501, {
        ok: false,
        erro: 'ingestão Meta indisponível: cadastre META_ACCESS_TOKEN e META_ACCOUNT_ID (só números) no painel de segredos do Skip',
      })
    }
  }
  // Google (E-12): SEM segredos — os dados chegam no corpo da rota, enviados
  // pelo Maestro (conector Composio). Nenhuma credencial GOOGLE_* no Skip.

  try {
    let linhas = []
    let avisoOrganico = ''

    if (fonte === 'meta_ads') {
      // ---- RN-09: conferência de permissões (só nomes, sem expor token) ----
      const resPerm = $http.send({
        url:
          'https://graph.facebook.com/v26.0/me/permissions?access_token=' +
          encodeURIComponent(token),
        method: 'GET',
        timeout: 30,
      })
      if (resPerm.statusCode !== 200) {
        const permErr = resPerm.json && resPerm.json.error ? resPerm.json.error : {}
        const codigo = permErr.code || resPerm.statusCode
        const fbtrace = permErr.fbtrace_id || ''
        gravarEstado(
          e.app,
          fonte,
          'erro_autenticacao',
          'falha na conferência de permissões (código ' +
            codigo +
            ') em ' +
            new Date().toISOString(),
          false,
        )
        // 10/200 = bloqueio de plataforma → acionar consultoria (contrato §5)
        return e.json(502, {
          ok: false,
          erro:
            'Meta rejeitou a conferência de permissões (código ' +
            codigo +
            ')' +
            (fbtrace ? ' · fbtrace ' + fbtrace : ''),
          acao:
            codigo === 10 || codigo === 200
              ? 'acionar consultoria (bloqueio de plataforma); não reconectar em série'
              : 'conferir o token no segredo META_ACCESS_TOKEN (uma nova tentativa)',
          ingested: 0,
        })
      }

      // ---- insights no NÓ DA CONTA (contrato: level=campaign, time_increment=1) ----
      // Reprocesso os últimos 7 dias (RN-10)
      const dias = []
      for (let i = 7; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400000)
        dias.push(d.toISOString().slice(0, 10))
      }
      const since = dias[0]
      const until = dias[dias.length - 1]
      const urlInsights =
        'https://graph.facebook.com/v26.0/act_' +
        conta +
        '/insights' +
        '?level=campaign&time_increment=1' +
        '&time_range=' +
        encodeURIComponent(JSON.stringify({ since: since, until: until })) +
        '&fields=campaign_id,campaign_name,objective,spend,impressions,reach,clicks,results' +
        '&limit=100&access_token=' +
        encodeURIComponent(token)

      // 22/12: o "Resultado" do Gerenciador vem em `results` (indicator + values[]).
      // Pega o valor da janela 'default' (ou o único); sem o campo, null.
      const lerResultadoMeta = function (r) {
        try {
          const lista = r && r.results ? r.results : []
          if (!lista || lista.length === 0) return null
          for (const item of lista) {
            const vals = item && item.values ? item.values : []
            for (const v of vals) {
              const aw = v.attribution_windows
              let padrao = false
              if (Array.isArray(aw)) {
                for (const w of aw) if (String(w) === 'default') padrao = true
              } else if (aw && String(aw) === 'default') {
                padrao = true
              }
              if (padrao || vals.length === 1) {
                const n = Number(v.value)
                return isNaN(n) ? null : n
              }
            }
          }
          return null
        } catch (eR) {
          return null
        }
      }

      let urlAtual = urlInsights
      let paginas = 0
      while (urlAtual && paginas < 20) {
        const res = $http.send({ url: urlAtual, method: 'GET', timeout: 30 })
        if (res.statusCode !== 200) {
          const err = res.json && res.json.error ? res.json.error : {}
          const codigo = err.code || res.statusCode
          const fbtrace = err.fbtrace_id || ''
          const msg = err.message || ''
          if (codigo === 190 || codigo === 10 || codigo === 200) {
            gravarEstado(
              e.app,
              fonte,
              'erro_autenticacao',
              'Meta rejeitou a leitura (código ' + codigo + ') em ' + new Date().toISOString(),
              false,
            )
            return e.json(502, {
              ok: false,
              erro:
                'Meta rejeitou a leitura (código ' +
                codigo +
                (msg ? ': ' + String(msg).slice(0, 120) : '') +
                ')' +
                (fbtrace ? ' · fbtrace ' + fbtrace : ''),
              acao:
                codigo === 10 || codigo === 200
                  ? 'acionar consultoria (bloqueio de plataforma); não reconectar em série'
                  : 'conferir o token no segredo META_ACCESS_TOKEN (uma nova tentativa)',
              ingested: 0,
            })
          }
          gravarEstado(
            e.app,
            fonte,
            'erro_api',
            'Meta retornou código ' + codigo + ' em ' + new Date().toISOString(),
            false,
          )
          return e.json(502, {
            ok: false,
            erro: 'Meta retornou código ' + codigo + (fbtrace ? ' · fbtrace ' + fbtrace : ''),
            ingested: 0,
          })
        }
        const json = res.json || {}
        for (const r of json.data || []) {
          if (!r || !r.campaign_id) continue
          linhas.push({
            campanhaId: String(r.campaign_id),
            campanhaNome: r.campaign_name || '',
            objetivo: r.objective || 'nao_informado',
            data: r.date_start || '',
            alcance: r.reach !== undefined && r.reach !== null ? Number(r.reach) : null,
            impressoes:
              r.impressions !== undefined && r.impressions !== null ? Number(r.impressions) : null,
            cliques: r.clicks !== undefined && r.clicks !== null ? Number(r.clicks) : null,
            gasto: r.spend !== undefined && r.spend !== null ? Number(r.spend) : null,
            resultados: lerResultadoMeta(r),
          })
        }
        paginas++
        urlAtual = json.paging && json.paging.next ? json.paging.next : null
      }

      // ---- orgânico: página + Instagram via me/accounts (token da página só em memória) ----
      try {
        const resAcc = $http.send({
          url:
            'https://graph.facebook.com/v26.0/me/accounts?fields=id,name,access_token,instagram_business_account&access_token=' +
            encodeURIComponent(token),
          method: 'GET',
          timeout: 30,
        })
        if (resAcc.statusCode === 200) {
          const accs = (resAcc.json && resAcc.json.data) || []
          for (const acc of accs) {
            const pageToken = acc.access_token || ''
            if (acc.id && pageToken) {
              // métricas vigentes (contrato §4: page_impressions* removidas)
              const resPage = $http.send({
                url:
                  'https://graph.facebook.com/v26.0/' +
                  acc.id +
                  '/insights?metric=page_media_view,page_total_media_view_unique,page_follows&period=day&since=' +
                  since +
                  '&until=' +
                  until +
                  '&access_token=' +
                  encodeURIComponent(pageToken),
                method: 'GET',
                timeout: 30,
              })
              if (resPage.statusCode === 200) {
                const pIns = (resPage.json && resPage.json.data) || []
                let seguidores = null
                let visualizacoes = null
                for (const m of pIns) {
                  const vals = (m.values || []).filter(function (v) {
                    return v && v.value !== undefined && v.value !== null && Number(v.value) > 0
                  })
                  if (!vals.length) continue
                  const soma = vals.reduce(function (a, v) {
                    return a + Number(v.value)
                  }, 0)
                  if (m.name === 'page_follows') seguidores = soma
                  if (m.name === 'page_media_view' || m.name === 'page_total_media_view_unique') {
                    visualizacoes = (visualizacoes || 0) + soma
                  }
                }
                // RN-06: sem métricas reais (>0), não gravar linha vazia — evita zero falso
                if (seguidores !== null || visualizacoes !== null) {
                  linhas.push({
                    campanhaId: 'page_' + acc.id,
                    campanhaNome: 'Orgânico — ' + (acc.name || 'Página Meta'),
                    objetivo: 'organico',
                    data: until,
                    alcance: null,
                    impressoes: null,
                    cliques: null,
                    gasto: null,
                    resultados: null,
                    seguidores: seguidores,
                    visualizacoes: visualizacoes,
                  })
                }
              } else {
                avisoOrganico = 'página sem insights (HTTP ' + resPage.statusCode + ')'
              }
            }
            // Instagram (métricas vigentes: views, reach — impressions/plays removidas)
            const ig = acc.instagram_business_account
            if (ig && ig.id && pageToken) {
              const resIg = $http.send({
                url:
                  'https://graph.facebook.com/v26.0/' +
                  ig.id +
                  '/insights?metric=views,reach&metric_type=total_value&period=day&since=' +
                  since +
                  '&until=' +
                  until +
                  '&access_token=' +
                  encodeURIComponent(pageToken),
                method: 'GET',
                timeout: 30,
              })
              if (resIg.statusCode === 200) {
                const iIns = (resIg.json && resIg.json.data) || []
                let views = null
                let alcance = null
                for (const m of iIns) {
                  const vals = (m.values || []).filter(function (v) {
                    return v && v.value !== undefined && v.value !== null && Number(v.value) > 0
                  })
                  if (!vals.length) continue
                  const soma = vals.reduce(function (a, v) {
                    return a + Number(v.value)
                  }, 0)
                  if (m.name === 'views') views = soma
                  if (m.name === 'reach') alcance = soma
                }
                // RN-06: sem métricas reais (>0), não gravar linha vazia — evita zero falso
                if (views !== null || alcance !== null) {
                  linhas.push({
                    campanhaId: 'ig_' + ig.id,
                    campanhaNome: 'Orgânico — Instagram @haisanmoveis',
                    objetivo: 'organico',
                    data: until,
                    alcance: alcance,
                    impressoes: null,
                    cliques: null,
                    gasto: null,
                    resultados: null,
                    seguidores: null,
                    visualizacoes: views,
                  })
                }
              }
            }
          }
        }
      } catch (errOrg) {
        avisoOrganico = 'orgânico indisponível nesta rodada (' + String(errOrg).slice(0, 80) + ')'
      }
    } else {
      // ---- Google Ads RECEBIDO do conector do Maestro (emenda E-12) ----
      // O Google NÃO é chamado daqui (proibido pela E-12): o Maestro lê a conta
      // 962-453-3125 pelo Composio e envia as linhas no CORPO desta rota.
      // Nenhuma credencial GOOGLE_* no Skip (nem segredo, nem chamada externa).
      const corpo = e.requestInfo().body || {}
      // DEFEITO CORRIGIDO (17/11): o padrao era '9624533125' (conta da HAISAN).
      // Quando o GOO7 mandava linhas SEM conta_id, o registro nascia com a conta
      // da Haisan no campo — e uma consulta por conta jogaria o dado do GOO7 na
      // Haisan. Agora, sem conta_id no corpo, o campo fica VAZIO: a empresa vem
      // do segredo/fonte, e a conta nao mente sobre de quem e o dado.
      const contaG = String(corpo.conta_id || (fonte === 'google_ads' ? '' : '')).replace(/-/g, '')
      const lote = corpo.linhas
      if (!Array.isArray(lote) || lote.length === 0) {
        return e.json(400, {
          ok: false,
          erro: 'corpo inválido: envie { "conta_id": "9624533125", "linhas": [ { "campanha_id", "campanha_nome", "data" (yyyy-mm-dd), "impressoes", "cliques", "gasto", "resultados", "objetivo" } ] }',
        })
      }
      let rejeitadas = 0
      for (const l of lote) {
        if (!l || typeof l !== 'object') {
          rejeitadas++
          continue
        }
        if (!l.campanha_id || !l.data || !/^\d{4}-\d{2}-\d{2}$/.test(String(l.data))) {
          rejeitadas++
          continue
        }
        const impr =
          l.impressoes !== undefined && l.impressoes !== null && l.impressoes !== ''
            ? Number(l.impressoes)
            : null
        const cliq =
          l.cliques !== undefined && l.cliques !== null && l.cliques !== ''
            ? Number(l.cliques)
            : null
        const gast =
          l.gasto !== undefined && l.gasto !== null && l.gasto !== '' ? Number(l.gasto) : null
        const resu =
          l.resultados !== undefined && l.resultados !== null && l.resultados !== ''
            ? Number(l.resultados)
            : null
        if (
          (impr === null || isNaN(impr)) &&
          (cliq === null || isNaN(cliq)) &&
          (gast === null || isNaN(gast))
        ) {
          rejeitadas++
          continue
        }
        linhas.push({
          campanhaId: String(l.campanha_id),
          campanhaNome: String(l.campanha_nome || ''),
          objetivo: String(l.objetivo || 'nao_informado'),
          data: String(l.data),
          alcance: null,
          impressoes: impr !== null && !isNaN(impr) ? impr : null,
          cliques: cliq !== null && !isNaN(cliq) ? cliq : null,
          gasto: gast !== null && !isNaN(gast) ? gast : null,
          resultados: resu !== null && !isNaN(resu) ? resu : null,
          contaG: contaG,
        })
      }
      if (linhas.length === 0) {
        gravarEstado(
          e.app,
          fonte,
          'erro_api',
          'lote rejeitado: ' + rejeitadas + ' linha(s) inválida(s) em ' + new Date().toISOString(),
          false,
        )
        return e.json(400, {
          ok: false,
          erro: 'nenhuma linha válida no lote (' + rejeitadas + ' rejeitada(s))',
          ingested: 0,
        })
      }
    }

    // ---- upsert idempotente (índice único: origem, canal, campanha_id, data) ----
    // findRecordsByFilter com data tipo date exige formato PB; para evitar
    // divergência de formato, a busca do existente usa só os campos de texto e
    // compara a data em JS (a janela de dedupe é pequena — ≤ 30 registros).
    const col = e.app.findCollectionByNameOrId('metricas_diarias')
    let gravados = 0
    for (const r of linhas) {
      if (!r.data) continue
      // DEFEITO CORRIGIDO (20/11): a busca do registro existente trazia uma
      // PÁGINA de 50 registros da campanha SEM recorte de data e comparava a
      // data em JS. Numa campanha com mais de 50 dias gravados (a Movienari tem
      // 80+) a data procurada ficava fora da página, o upsert não achava o
      // registro, tentava CRIAR e o índice único (origem, canal, campanha_id,
      // data) recusava — derrubando o LOTE INTEIRO com 500. Era isso que fazia
      // a ingestão diária falhar desde 19/11. Agora a data vai no filtro.
      const filtro =
        "origem='api' && canal='" +
        fonte +
        "' && campanha_id='" +
        r.campanhaId +
        "' && data >= '" +
        r.data +
        " 00:00:00' && data <= '" +
        r.data +
        " 23:59:59.999Z'"
      let rec = null
      const candidatos = e.app.findRecordsByFilter(col, filtro, '', 5, 0)
      for (const c of candidatos) {
        if (String(c.get('data')).slice(0, 10) === r.data) {
          rec = e.app.findRecordById(col, c.id)
          break
        }
      }
      // O índice único NÃO inclui empresa: o mesmo dia pode existir gravado com
      // `empresa` vazia (carga antiga) e escapar de um filtro por empresa.
      if (!rec) {
        let cand = []
        try {
          cand = e.app.findRecordsByFilter(
            col,
            "origem='api' && canal='" + fonte + "' && campanha_id='" + r.campanhaId + "'",
            '',
            400,
            0,
          )
        } catch (eC2) {}
        for (const c of cand) {
          if (String(c.get('data')).slice(0, 10) === r.data) {
            rec = e.app.findRecordById(col, c.id)
            break
          }
        }
      }
      if (!rec) {
        rec = new Record(col)
        rec.set('origem', 'api')
        rec.set('canal', fonte)
      }
      // DEFEITO CORRIGIDO (17/11): a empresa só era gravada quando o registro
      // era NOVO, e o ramo ORGÂNICO da Meta ("Orgânico — Página") escapava
      // porque entra na mesma lista `linhas`. Resultado: 1 registro de hoje
      // nasceu sem empresa. Agora a empresa é carimbada SEMPRE, novo ou
      // existente, para qualquer linha.
      if (idEmpresaIngest !== '') {
        try {
          rec.set('empresa', idEmpresaIngest)
        } catch (eEmpR) {}
      }
      const ehOrganico = r.objetivo === 'organico'
      rec.set('natureza', ehOrganico ? 'organico' : 'pago')
      // Só grava a conta se ela existe: no Google ela identifica a empresa, e
      // uma conta errada aqui faz a empresa errada "dona" do registro.
      var contaParaGravar = String(r.contaG || conta || '')
      if (contaParaGravar !== '') rec.set('conta_id', contaParaGravar)
      rec.set('campanha_id', r.campanhaId)
      rec.set('campanha_nome', r.campanhaNome)
      rec.set('objetivo', r.objetivo || 'nao_informado')
      // CA-2-01 (card b327b4ea): preservar raw da fonte + tipo do resultado.
      // Meta: objective_raw = código da API (ex. OUTCOME_AWARENESS); result_type
      // null (a fonte não fornece tipo separado). Google: result_type 'conversoes'
      // (all_conversions) quando o lote traz resultados.
      if (fonte === 'meta_ads') {
        rec.set('objective_raw', r.objetivo || 'nao_informado')
        // 22/12: `results` da Meta só vira resultado quando o objetivo é de
        // lead (OUTCOME_LEADS); alcance/clique não é conversão comparável.
        if (
          String(r.objetivo || '') === 'OUTCOME_LEADS' &&
          r.resultados !== null &&
          r.resultados !== undefined
        ) {
          rec.set('result_type', 'conversoes')
        } else {
          rec.set('result_type', null)
        }
      } else {
        rec.set('objective_raw', r.objetivo || 'nao_informado')
        rec.set(
          'result_type',
          r.resultados !== null && r.resultados !== undefined ? 'conversoes' : null,
        )
      }
      rec.set('data', r.data)
      if (r.alcance !== null && r.alcance !== undefined) rec.set('alcance', r.alcance)
      if (r.impressoes !== null && r.impressoes !== undefined) rec.set('impressoes', r.impressoes)
      if (r.cliques !== null && r.cliques !== undefined) rec.set('cliques', r.cliques)
      if (r.gasto !== null && r.gasto !== undefined) rec.set('gasto', r.gasto)
      if (fonte === 'meta_ads') {
        if (
          String(r.objetivo || '') === 'OUTCOME_LEADS' &&
          r.resultados !== null &&
          r.resultados !== undefined
        ) {
          rec.set('resultados', r.resultados)
        } else {
          rec.set('resultados', null)
        }
      } else if (r.resultados !== null && r.resultados !== undefined) {
        rec.set('resultados', r.resultados)
      }
      e.app.save(rec)
      gravados++
    }

    // RN-07: última ingestão só avança em sucesso
    gravarEstado(e.app, fonte, 'conectado', avisoOrganico, true)
    console.log('ingestão ' + fonte + ': ' + gravados + ' registros')
    return e.json(200, { ok: true, ingested: gravados, fonte: fonte, aviso: avisoOrganico || null })
  } catch (err) {
    gravarEstado(
      e.app,
      fonte,
      'erro_api',
      'exceção na ingestão em ' + new Date().toISOString(),
      false,
    )
    return e.json(500, {
      ok: false,
      erro: 'ingestão falhou; dados anteriores preservados',
      detalhe: String(err).slice(0, 200),
    })
  }
})
