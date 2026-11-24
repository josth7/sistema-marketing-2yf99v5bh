/// <reference path="../pb_data/types.d.ts" />
/**
 * Fixtures da SPEC-4-005 (rotas de captura) — só prova, 23/11.
 *
 * Todas: login obrigatório e SÓ a conta gestao.fixture.fechamento. As que
 * gravam agem só na empresa TESTE e em registros `fixture=true`. Nenhuma envia
 * nada para fora (a venda fixture nasce `fixture=true`, que os envios da Meta
 * e do Google ignoram).
 *
 * POST /backend/v1/fixtures/elenco/instrumentacao/semear
 *   Cria os leads do TDD na TESTE (origem_import='prova-4-005'): 10 Meta (9 com
 *   campanha), 4 Google (0 com campanha), 2 WhatsApp, 1 sem origem; e 1 venda
 *   aceita pela Meta (estado sent + meta_event_id) de um lead Meta.
 * POST /backend/v1/fixtures/elenco/instrumentacao/tick { lote, falhar }
 *   Roda o MESMO cálculo do cron só para a TESTE. lote=true conta só os leads
 *   'prova-4-005' (o elenco da 0190 também tem leads fixture recentes);
 *   falhar=true simula a falha do cálculo (caminho de erro da SPEC).
 * POST /backend/v1/fixtures/elenco/instrumentacao/envelhecer { rota, item, dias }
 *   Recua a data de uma conferência manual da TESTE (regra dos 30 dias).
 * GET  /backend/v1/fixtures/elenco/instrumentacao/amostra
 *   REGRESSÃO: roda o cálculo na Haisan SEM GRAVAR e devolve os números e uma
 *   amostra de 5 leads (id, origem e campos de origem preenchidos ou não, rota
 *   calculada) — sem nome, telefone ou e-mail. Só leitura.
 * GET  /backend/v1/fixtures/elenco/instrumentacao/estado
 * POST /backend/v1/fixtures/elenco/instrumentacao/limpar { apenas }
 *   Apaga os leads e a venda 'prova-4-005' e as linhas de instrumentacao_rotas
 *   da TESTE (apenas='conversoes' apaga só a venda).
 */

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/instrumentacao/semear',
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
    const colL = $app.findCollectionByNameOrId('crm_leads')
    const agora = new Date().toISOString().replace('T', ' ')
    const criar = (nome, origem, campanha) => {
      const l = new Record(colL)
      l.set('nome', 'PROVA-4-005 ' + nome)
      l.set('origem', origem)
      l.set('campanha', campanha)
      l.set('data_lead', agora)
      l.set('status', 'entrada_lead')
      l.set('owner_id', e.auth.id)
      l.set('empresa', idTeste)
      l.set('fixture', true)
      l.set('origem_import', 'prova-4-005')
      $app.save(l)
      return l
    }
    const ja = $app.findRecordsByFilter(
      'crm_leads',
      "empresa='" + idTeste + "' && fixture=true && origem_import='prova-4-005'",
      '',
      1,
      0,
    )
    if (ja.length > 0) return e.json(409, { ok: false, erro: 'já semeado — chame /limpar antes' })
    var primeiroMeta = null
    var n = 0
    for (var i = 1; i <= 10; i++) {
      const l = criar('Meta ' + i, 'meta', i <= 9 ? 'prova-4-005-campanha' : '')
      if (!primeiroMeta) primeiroMeta = l
      n++
    }
    for (var j = 1; j <= 4; j++) {
      criar('Google ' + j, 'google', '')
      n++
    }
    for (var k = 1; k <= 2; k++) {
      criar('WhatsApp ' + k, 'whatsapp', '')
      n++
    }
    criar('sem origem', '', '')
    n++
    const c = new Record($app.findCollectionByNameOrId('conversion_events'))
    c.set('lead_id', primeiroMeta.id)
    c.set('valor', 100)
    c.set('canal', 'meta')
    c.set('descricao', 'PROVA-4-005 venda fixture')
    c.set('estado', 'sent')
    c.set('meta_event_id', 'fixture-prova-4-005')
    c.set('event_name', 'Purchase')
    c.set('tentativas', 1)
    c.set('enviado_em', agora)
    c.set('dedupe_key', 'prova-4-005:meta')
    c.set('empresa', idTeste)
    c.set('fixture', true)
    $app.save(c)
    return e.json(200, { ok: true, leads: n, conversoes: 1 })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/instrumentacao/tick',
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
    // ===== cálculo das rotas de captura (SPEC-4-005) — bloco idêntico no cron,
    // na marcação e na rota fixture (o JSVM não deixa compartilhar função) =====
    const INSTR = (() => {
      const ROTAS = ['meta_ads', 'google_ads', 'site', 'whatsapp', 'instagram']
      const NOME_ROTA = {
        meta_ads: 'Anúncios Meta',
        google_ads: 'Anúncios Google',
        site: 'Site',
        whatsapp: 'WhatsApp direto',
        instagram: 'Instagram orgânico',
      }
      const ITENS = {
        meta_ads: ['utm_anuncios'],
        google_ads: ['utm_anuncios', 'tag_google'],
        site: ['pixel_site'],
        whatsapp: [],
        instagram: [],
      }
      const NOME_ITEM = {
        utm_anuncios: 'UTM padrão nos anúncios',
        tag_google: 'Tag do Google no site',
        pixel_site: 'Pixel do site',
      }
      const ACAO_ITEM = {
        meta_ads: {
          utm_anuncios: 'Pedir à agência UTM padrão nos anúncios da Meta e marcar aqui',
        },
        google_ads: {
          utm_anuncios: 'Pedir à agência UTM padrão nos anúncios do Google e marcar aqui',
          tag_google: 'Pedir à agência a conferência da tag do Google no site e marcar aqui',
        },
        site: { pixel_site: 'Pedir à agência a conferência do pixel do site e marcar aqui' },
      }
      const PAGAS = { meta_ads: 'Meta', google_ads: 'Google' }
      // campo JSON pode vir como bytes UTF-8: decodifica de verdade (acentos)
      const utf8 = (b) => {
        var s = ''
        for (var i = 0; i < b.length; ) {
          const c = b[i++]
          if (c < 128) s += String.fromCharCode(c)
          else if (c < 224) s += String.fromCharCode(((c & 31) << 6) | (b[i++] & 63))
          else if (c < 240) {
            const c2 = b[i++]
            const c3 = b[i++]
            s += String.fromCharCode(((c & 15) << 12) | ((c2 & 63) << 6) | (c3 & 63))
          } else {
            const d2 = b[i++]
            const d3 = b[i++]
            const d4 = b[i++]
            const cp = (((c & 7) << 18) | ((d2 & 63) << 12) | ((d3 & 63) << 6) | (d4 & 63)) - 65536
            s += String.fromCharCode(55296 + (cp >> 10), 56320 + (cp & 1023))
          }
        }
        return s
      }
      const lerJ = (r) => {
        try {
          if (Array.isArray(r) && r.length > 0 && typeof r[0] === 'number')
            return JSON.parse(utf8(r))
          if (typeof r === 'string') return r === '' ? null : JSON.parse(r)
          return r || null
        } catch (x) {
          return null
        }
      }
      const txt = (r, campo) => {
        try {
          const v = r.get(campo)
          return v === null || v === undefined ? '' : String(v)
        } catch (x) {
          return ''
        }
      }
      const pbData = (ms) => new Date(ms).toISOString().replace('T', ' ')
      const ms = (s) => {
        const t = Date.parse(String(s || '').replace(' ', 'T'))
        return isNaN(t) ? 0 : t
      }
      const pct = (a, b) => (b > 0 ? Math.round((1000 * a) / b) / 10 : 0)
      // rota de um lead (mapeamento da SPEC); '' = origem sem rota (manual,
      // importação, carteira...); null = origem não registrada
      const rotaDoLead = (origem, anuncioFonte, canal) => {
        if (origem === '') return null
        if (origem === 'meta' || anuncioFonte !== '') return 'meta_ads'
        if (origem === 'google') return 'google_ads'
        if (origem === 'site') return 'site'
        if (origem === 'whatsapp') return 'whatsapp'
        if (origem === 'organico' && canal === 'organico') return 'instagram'
        return ''
      }
      // estado da rota: a primeira regra que vale decide (vermelho > amarelo > verde)
      const derivar = (rota, n, agoraMs) => {
        const motivos = []
        const manual = n.manual || {}
        for (const it of ITENS[rota] || []) {
          const m = manual[it]
          const em = m && m.conferido_em ? ms(m.conferido_em) : 0
          if (!em) {
            motivos.push({
              nivel: 'vermelho',
              texto: NOME_ITEM[it] + ': nunca conferido',
              acao: ACAO_ITEM[rota][it],
            })
          } else {
            const dias = Math.floor((agoraMs - em) / 86400000)
            if (dias > 30)
              motivos.push({
                nivel: 'amarelo',
                texto: NOME_ITEM[it] + ': conferido há ' + dias + ' dias (mais de 30)',
                acao: ACAO_ITEM[rota][it],
              })
          }
        }
        if (!n.calculado) {
          motivos.push({
            nivel: 'amarelo',
            texto: 'aguardando o primeiro cálculo diário',
            acao: 'Esperar o cálculo das 06:30',
          })
        } else {
          const paga = PAGAS[rota]
          const acaoUtm = paga ? ACAO_ITEM[rota].utm_anuncios : ''
          if (paga && n.leads_7d > 0 && n.pct_campanha === 0)
            motivos.push({
              nivel: 'vermelho',
              texto: 'nenhum lead da rota com campanha nos últimos 7 dias (0%)',
              acao: acaoUtm,
            })
          if (n.leads_7d === 0)
            motivos.push({
              nivel: 'amarelo',
              texto: 'sem leads no período (7 dias)',
              acao: 'Conferir se a rota está no ar (anúncio ativo, link ou formulário)',
            })
          if (paga && n.leads_7d > 0 && n.pct_campanha > 0 && n.pct_campanha < 80)
            motivos.push({
              nivel: 'amarelo',
              texto: 'só ' + n.pct_campanha + '% dos leads com campanha (meta: 80%)',
              acao: acaoUtm,
            })
          if (paga && n.conversoes_30d === 0)
            motivos.push({
              nivel: 'amarelo',
              texto:
                rota === 'meta_ads'
                  ? 'nenhuma venda aceita pela Meta em 30 dias'
                  : 'nenhuma venda aceita pelo Google em 30 dias',
              acao:
                rota === 'meta_ads'
                  ? 'Conferir o envio de vendas para a Meta (tela Conversões)'
                  : 'Conferir o envio de vendas para o Google (tela Conversões)',
            })
        }
        const temV = motivos.some((m) => m.nivel === 'vermelho')
        const temA = motivos.some((m) => m.nivel === 'amarelo')
        const estado = temV ? 'vermelho' : temA ? 'amarelo' : 'verde'
        const acoes = []
        for (const m of motivos) {
          if (m.nivel !== estado || !m.acao) continue
          if (acoes.indexOf(m.acao) < 0) acoes.push(m.acao)
        }
        return { estado: estado, motivos: motivos, acao_sugerida: acoes.join('; ') }
      }
      const linha = (app, emp, rota) => {
        try {
          const rs = app.findRecordsByFilter(
            'instrumentacao_rotas',
            "empresa='" + emp + "' && rota='" + rota + "'",
            '',
            1,
            0,
          )
          if (rs.length > 0) return rs[0]
        } catch (x) {}
        return null
      }
      const nums = (r) => ({
        calculado: !!r && txt(r, 'calculado_em') !== '',
        leads_7d: r ? Number(r.get('leads_7d') || 0) : 0,
        pct_campanha: r ? Number(r.get('pct_campanha') || 0) : 0,
        conversoes_30d: r ? Number(r.get('conversoes_30d') || 0) : 0,
        manual: (r && lerJ(r.get('manual'))) || {},
      })
      const aplicarEstado = (r, rota, n, agoraMs) => {
        const d = derivar(rota, n, agoraMs)
        const antes = txt(r, 'estado')
        const desde = txt(r, 'vermelho_desde')
        r.set('estado', d.estado)
        r.set('motivos', JSON.stringify(d.motivos))
        r.set('acao_sugerida', d.acao_sugerida.slice(0, 1000))
        if (d.estado === 'vermelho') {
          if (!(antes === 'vermelho' && desde !== '')) r.set('vermelho_desde', pbData(agoraMs))
        } else {
          r.set('vermelho_desde', '')
        }
        return d
      }
      // opts: { fixture, lote, gravar, falhar, amostra }
      const calcularEmpresa = (app, emp, opts) => {
        const o = opts || {}
        const agoraMs = Date.now()
        const desde7 = pbData(agoraMs - 7 * 86400000)
        const desde30 = pbData(agoraMs - 30 * 86400000)
        const fx = o.fixture ? 'true' : 'false'
        const empQ = String(emp).replace(/'/g, '')
        const loteQ = o.lote ? " && origem_import='" + String(o.lote).replace(/'/g, '') + "'" : ''
        const filtro =
          "empresa='" +
          empQ +
          "' && fixture=" +
          fx +
          loteQ +
          " && ((data_lead != '' && data_lead >= '" +
          desde7 +
          "') || (data_lead = '' && created >= '" +
          desde7 +
          "'))"
        const por = {}
        for (const rt of ROTAS) por[rt] = { n: 0, camp: 0 }
        var total = 0
        var semOrigem = 0
        var semRota = 0
        const idsLote = {}
        const amostra = []
        const jaNaAmostra = {}
        const extras = []
        for (var pg = 0; pg < 40; pg++) {
          const rs = app.findRecordsByFilter('crm_leads', filtro, '', 500, pg * 500)
          for (const l of rs) {
            total++
            idsLote[l.id] = true
            const origem = txt(l, 'origem')
            const fonte = txt(l, 'anuncio_fonte')
            const canal = txt(l, 'canal_atendimento')
            const rota = rotaDoLead(origem, fonte, canal)
            const temCamp = txt(l, 'campanha') !== '' || txt(l, 'anuncio_id') !== ''
            if (rota === null) semOrigem++
            else if (rota === '') semRota++
            else {
              por[rota].n++
              if (temCamp) por[rota].camp++
            }
            if (o.amostra) {
              const chave = rota === null ? 'nula' : rota || 'sem_rota'
              const destino = !jaNaAmostra[chave] ? amostra : extras
              jaNaAmostra[chave] = true
              if (destino.length < o.amostra) {
                destino.push({
                  id: l.id,
                  origem: origem,
                  tem_campanha: txt(l, 'campanha') !== '',
                  tem_anuncio_id: txt(l, 'anuncio_id') !== '',
                  tem_anuncio_fonte: fonte !== '',
                  canal_atendimento: canal,
                  rota: rota === null ? 'origem_nao_registrada' : rota || 'sem_rota',
                })
              }
            }
          }
          if (rs.length < 500) break
        }
        // vendas aceitas em 30 dias (Meta: enviada com meta_event_id; Google: 'enviado')
        var metaOk = 0
        var googleOk = 0
        const empDoLead = {}
        const convs = app.findRecordsByFilter(
          'conversion_events',
          'fixture=' +
            fx +
            " && ((enviado_em != '' && enviado_em >= '" +
            desde30 +
            "') || (enviado_google_em != '' && enviado_google_em >= '" +
            desde30 +
            "'))",
          '',
          5000,
          0,
        )
        for (const c of convs) {
          const leadId = txt(c, 'lead_id')
          if (o.lote && !idsLote[leadId]) continue
          var ce = txt(c, 'empresa')
          if (ce === '') {
            if (empDoLead[leadId] === undefined) {
              try {
                empDoLead[leadId] = txt(app.findRecordById('crm_leads', leadId), 'empresa')
              } catch (xL) {
                empDoLead[leadId] = ''
              }
            }
            ce = empDoLead[leadId]
          }
          if (ce !== emp) continue
          const est = txt(c, 'estado')
          if (
            (est === 'sent' || est === 'enviado') &&
            txt(c, 'meta_event_id') !== '' &&
            txt(c, 'enviado_em') >= desde30
          )
            metaOk++
          if (txt(c, 'estado_google') === 'enviado' && txt(c, 'enviado_google_em') >= desde30)
            googleOk++
        }
        if (o.falhar) throw new Error('falha simulada pela prova (fixture)')
        const comOrigem = total - semOrigem
        const res = {
          empresa: emp,
          calculado_em: pbData(agoraMs),
          geral: {
            leads_7d: total,
            leads_com_origem: comOrigem,
            sem_origem: semOrigem,
            sem_rota: semRota,
            pct_origem: pct(comOrigem, total),
          },
          rotas: {},
          amostra: o.amostra ? amostra.concat(extras).slice(0, o.amostra) : [],
        }
        const col = o.gravar ? app.findCollectionByNameOrId('instrumentacao_rotas') : null
        for (const rt of ROTAS) {
          const n = por[rt]
          const conv = rt === 'meta_ads' ? metaOk : rt === 'google_ads' ? googleOk : 0
          const r0 = linha(app, empQ, rt)
          const nn = {
            calculado: true,
            leads_7d: n.n,
            pct_campanha: PAGAS[rt] ? pct(n.camp, n.n) : 0,
            conversoes_30d: conv,
            manual: (r0 && lerJ(r0.get('manual'))) || {},
          }
          var d = null
          if (o.gravar) {
            const r = r0 || new Record(col)
            r.set('empresa', empQ)
            r.set('rota', rt)
            r.set('fixture', !!o.fixture)
            r.set('leads_7d', n.n)
            r.set('leads_com_campanha', PAGAS[rt] ? n.camp : 0)
            r.set('pct_campanha', nn.pct_campanha)
            r.set('conversoes_30d', conv)
            r.set('pct_origem', res.geral.pct_origem)
            r.set('calculado_em', res.calculado_em)
            if (!r0) r.set('manual', JSON.stringify({}))
            d = aplicarEstado(r, rt, nn, agoraMs)
            app.save(r)
          } else {
            d = derivar(rt, nn, agoraMs)
          }
          res.rotas[rt] = {
            leads_7d: n.n,
            leads_com_campanha: PAGAS[rt] ? n.camp : 0,
            pct_campanha: nn.pct_campanha,
            conversoes_30d: conv,
            estado: d.estado,
            acao_sugerida: d.acao_sugerida,
          }
        }
        if (o.gravar) {
          const g0 = linha(app, empQ, 'geral')
          const g = g0 || new Record(col)
          g.set('empresa', empQ)
          g.set('rota', 'geral')
          g.set('fixture', !!o.fixture)
          g.set('leads_7d', total)
          g.set('leads_com_origem', comOrigem)
          g.set('sem_origem', semOrigem)
          g.set('sem_rota', semRota)
          g.set('pct_origem', res.geral.pct_origem)
          g.set('calculado_em', res.calculado_em)
          g.set('estado', '')
          if (!g0) g.set('manual', JSON.stringify({}))
          app.save(g)
        }
        return res
      }
      // falha: mantém o último cálculo e só registra quando e por quê falhou
      const marcarFalha = (app, emp, erro) => {
        try {
          const empQ = String(emp).replace(/'/g, '')
          var g = linha(app, empQ, 'geral')
          if (!g) {
            g = new Record(app.findCollectionByNameOrId('instrumentacao_rotas'))
            g.set('empresa', empQ)
            g.set('rota', 'geral')
            g.set('manual', JSON.stringify({}))
          }
          g.set('ultima_falha_em', pbData(Date.now()))
          g.set('ultima_falha', String(erro || '').slice(0, 300))
          app.save(g)
        } catch (xF) {}
      }
      return {
        ROTAS: ROTAS,
        NOME_ROTA: NOME_ROTA,
        ITENS: ITENS,
        NOME_ITEM: NOME_ITEM,
        lerJ: lerJ,
        txt: txt,
        pbData: pbData,
        linha: linha,
        nums: nums,
        derivar: derivar,
        aplicarEstado: aplicarEstado,
        calcularEmpresa: calcularEmpresa,
        marcarFalha: marcarFalha,
      }
    })()
    // ===== fim do bloco de cálculo =====
    const body = e.requestInfo().body || {}
    try {
      const r = INSTR.calcularEmpresa($app, idTeste, {
        fixture: true,
        lote: body.lote ? 'prova-4-005' : '',
        gravar: true,
        falhar: body.falhar === true,
      })
      return e.json(200, { ok: true, resultado: r })
    } catch (eC) {
      INSTR.marcarFalha($app, idTeste, String(eC))
      return e.json(200, { ok: false, erro: String(eC).slice(0, 200) })
    }
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/instrumentacao/envelhecer',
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
    const body = e.requestInfo().body || {}
    const rota = String(body.rota || '').replace(/'/g, '')
    const item = String(body.item || '')
    const dias = Number(body.dias || 0)
    const rs = $app.findRecordsByFilter(
      'instrumentacao_rotas',
      "empresa='" + idTeste + "' && rota='" + rota + "'",
      '',
      1,
      0,
    )
    if (rs.length === 0) return e.json(404, { ok: false, erro: 'linha da TESTE não existe' })
    const r = rs[0]
    var manual = {}
    try {
      const raw = r.get('manual')
      manual =
        Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number'
          ? JSON.parse(decodeURIComponent(escape(String.fromCharCode.apply(null, raw))))
          : typeof raw === 'string'
            ? JSON.parse(raw || '{}')
            : raw || {}
    } catch (eJ) {}
    if (!manual[item]) return e.json(404, { ok: false, erro: 'conferência não marcada' })
    manual[item].conferido_em = new Date(Date.now() - dias * 86400000).toISOString()
    r.set('manual', JSON.stringify(manual))
    $app.save(r)
    return e.json(200, { ok: true, conferido_em: manual[item].conferido_em })
  },
  $apis.requireAuth(),
)

routerAdd(
  'GET',
  '/backend/v1/fixtures/elenco/instrumentacao/amostra',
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
    // ===== cálculo das rotas de captura (SPEC-4-005) — bloco idêntico no cron,
    // na marcação e na rota fixture (o JSVM não deixa compartilhar função) =====
    const INSTR = (() => {
      const ROTAS = ['meta_ads', 'google_ads', 'site', 'whatsapp', 'instagram']
      const NOME_ROTA = {
        meta_ads: 'Anúncios Meta',
        google_ads: 'Anúncios Google',
        site: 'Site',
        whatsapp: 'WhatsApp direto',
        instagram: 'Instagram orgânico',
      }
      const ITENS = {
        meta_ads: ['utm_anuncios'],
        google_ads: ['utm_anuncios', 'tag_google'],
        site: ['pixel_site'],
        whatsapp: [],
        instagram: [],
      }
      const NOME_ITEM = {
        utm_anuncios: 'UTM padrão nos anúncios',
        tag_google: 'Tag do Google no site',
        pixel_site: 'Pixel do site',
      }
      const ACAO_ITEM = {
        meta_ads: {
          utm_anuncios: 'Pedir à agência UTM padrão nos anúncios da Meta e marcar aqui',
        },
        google_ads: {
          utm_anuncios: 'Pedir à agência UTM padrão nos anúncios do Google e marcar aqui',
          tag_google: 'Pedir à agência a conferência da tag do Google no site e marcar aqui',
        },
        site: { pixel_site: 'Pedir à agência a conferência do pixel do site e marcar aqui' },
      }
      const PAGAS = { meta_ads: 'Meta', google_ads: 'Google' }
      // campo JSON pode vir como bytes UTF-8: decodifica de verdade (acentos)
      const utf8 = (b) => {
        var s = ''
        for (var i = 0; i < b.length; ) {
          const c = b[i++]
          if (c < 128) s += String.fromCharCode(c)
          else if (c < 224) s += String.fromCharCode(((c & 31) << 6) | (b[i++] & 63))
          else if (c < 240) {
            const c2 = b[i++]
            const c3 = b[i++]
            s += String.fromCharCode(((c & 15) << 12) | ((c2 & 63) << 6) | (c3 & 63))
          } else {
            const d2 = b[i++]
            const d3 = b[i++]
            const d4 = b[i++]
            const cp = (((c & 7) << 18) | ((d2 & 63) << 12) | ((d3 & 63) << 6) | (d4 & 63)) - 65536
            s += String.fromCharCode(55296 + (cp >> 10), 56320 + (cp & 1023))
          }
        }
        return s
      }
      const lerJ = (r) => {
        try {
          if (Array.isArray(r) && r.length > 0 && typeof r[0] === 'number')
            return JSON.parse(utf8(r))
          if (typeof r === 'string') return r === '' ? null : JSON.parse(r)
          return r || null
        } catch (x) {
          return null
        }
      }
      const txt = (r, campo) => {
        try {
          const v = r.get(campo)
          return v === null || v === undefined ? '' : String(v)
        } catch (x) {
          return ''
        }
      }
      const pbData = (ms) => new Date(ms).toISOString().replace('T', ' ')
      const ms = (s) => {
        const t = Date.parse(String(s || '').replace(' ', 'T'))
        return isNaN(t) ? 0 : t
      }
      const pct = (a, b) => (b > 0 ? Math.round((1000 * a) / b) / 10 : 0)
      // rota de um lead (mapeamento da SPEC); '' = origem sem rota (manual,
      // importação, carteira...); null = origem não registrada
      const rotaDoLead = (origem, anuncioFonte, canal) => {
        if (origem === '') return null
        if (origem === 'meta' || anuncioFonte !== '') return 'meta_ads'
        if (origem === 'google') return 'google_ads'
        if (origem === 'site') return 'site'
        if (origem === 'whatsapp') return 'whatsapp'
        if (origem === 'organico' && canal === 'organico') return 'instagram'
        return ''
      }
      // estado da rota: a primeira regra que vale decide (vermelho > amarelo > verde)
      const derivar = (rota, n, agoraMs) => {
        const motivos = []
        const manual = n.manual || {}
        for (const it of ITENS[rota] || []) {
          const m = manual[it]
          const em = m && m.conferido_em ? ms(m.conferido_em) : 0
          if (!em) {
            motivos.push({
              nivel: 'vermelho',
              texto: NOME_ITEM[it] + ': nunca conferido',
              acao: ACAO_ITEM[rota][it],
            })
          } else {
            const dias = Math.floor((agoraMs - em) / 86400000)
            if (dias > 30)
              motivos.push({
                nivel: 'amarelo',
                texto: NOME_ITEM[it] + ': conferido há ' + dias + ' dias (mais de 30)',
                acao: ACAO_ITEM[rota][it],
              })
          }
        }
        if (!n.calculado) {
          motivos.push({
            nivel: 'amarelo',
            texto: 'aguardando o primeiro cálculo diário',
            acao: 'Esperar o cálculo das 06:30',
          })
        } else {
          const paga = PAGAS[rota]
          const acaoUtm = paga ? ACAO_ITEM[rota].utm_anuncios : ''
          if (paga && n.leads_7d > 0 && n.pct_campanha === 0)
            motivos.push({
              nivel: 'vermelho',
              texto: 'nenhum lead da rota com campanha nos últimos 7 dias (0%)',
              acao: acaoUtm,
            })
          if (n.leads_7d === 0)
            motivos.push({
              nivel: 'amarelo',
              texto: 'sem leads no período (7 dias)',
              acao: 'Conferir se a rota está no ar (anúncio ativo, link ou formulário)',
            })
          if (paga && n.leads_7d > 0 && n.pct_campanha > 0 && n.pct_campanha < 80)
            motivos.push({
              nivel: 'amarelo',
              texto: 'só ' + n.pct_campanha + '% dos leads com campanha (meta: 80%)',
              acao: acaoUtm,
            })
          if (paga && n.conversoes_30d === 0)
            motivos.push({
              nivel: 'amarelo',
              texto:
                rota === 'meta_ads'
                  ? 'nenhuma venda aceita pela Meta em 30 dias'
                  : 'nenhuma venda aceita pelo Google em 30 dias',
              acao:
                rota === 'meta_ads'
                  ? 'Conferir o envio de vendas para a Meta (tela Conversões)'
                  : 'Conferir o envio de vendas para o Google (tela Conversões)',
            })
        }
        const temV = motivos.some((m) => m.nivel === 'vermelho')
        const temA = motivos.some((m) => m.nivel === 'amarelo')
        const estado = temV ? 'vermelho' : temA ? 'amarelo' : 'verde'
        const acoes = []
        for (const m of motivos) {
          if (m.nivel !== estado || !m.acao) continue
          if (acoes.indexOf(m.acao) < 0) acoes.push(m.acao)
        }
        return { estado: estado, motivos: motivos, acao_sugerida: acoes.join('; ') }
      }
      const linha = (app, emp, rota) => {
        try {
          const rs = app.findRecordsByFilter(
            'instrumentacao_rotas',
            "empresa='" + emp + "' && rota='" + rota + "'",
            '',
            1,
            0,
          )
          if (rs.length > 0) return rs[0]
        } catch (x) {}
        return null
      }
      const nums = (r) => ({
        calculado: !!r && txt(r, 'calculado_em') !== '',
        leads_7d: r ? Number(r.get('leads_7d') || 0) : 0,
        pct_campanha: r ? Number(r.get('pct_campanha') || 0) : 0,
        conversoes_30d: r ? Number(r.get('conversoes_30d') || 0) : 0,
        manual: (r && lerJ(r.get('manual'))) || {},
      })
      const aplicarEstado = (r, rota, n, agoraMs) => {
        const d = derivar(rota, n, agoraMs)
        const antes = txt(r, 'estado')
        const desde = txt(r, 'vermelho_desde')
        r.set('estado', d.estado)
        r.set('motivos', JSON.stringify(d.motivos))
        r.set('acao_sugerida', d.acao_sugerida.slice(0, 1000))
        if (d.estado === 'vermelho') {
          if (!(antes === 'vermelho' && desde !== '')) r.set('vermelho_desde', pbData(agoraMs))
        } else {
          r.set('vermelho_desde', '')
        }
        return d
      }
      // opts: { fixture, lote, gravar, falhar, amostra }
      const calcularEmpresa = (app, emp, opts) => {
        const o = opts || {}
        const agoraMs = Date.now()
        const desde7 = pbData(agoraMs - 7 * 86400000)
        const desde30 = pbData(agoraMs - 30 * 86400000)
        const fx = o.fixture ? 'true' : 'false'
        const empQ = String(emp).replace(/'/g, '')
        const loteQ = o.lote ? " && origem_import='" + String(o.lote).replace(/'/g, '') + "'" : ''
        const filtro =
          "empresa='" +
          empQ +
          "' && fixture=" +
          fx +
          loteQ +
          " && ((data_lead != '' && data_lead >= '" +
          desde7 +
          "') || (data_lead = '' && created >= '" +
          desde7 +
          "'))"
        const por = {}
        for (const rt of ROTAS) por[rt] = { n: 0, camp: 0 }
        var total = 0
        var semOrigem = 0
        var semRota = 0
        const idsLote = {}
        const amostra = []
        const jaNaAmostra = {}
        const extras = []
        for (var pg = 0; pg < 40; pg++) {
          const rs = app.findRecordsByFilter('crm_leads', filtro, '', 500, pg * 500)
          for (const l of rs) {
            total++
            idsLote[l.id] = true
            const origem = txt(l, 'origem')
            const fonte = txt(l, 'anuncio_fonte')
            const canal = txt(l, 'canal_atendimento')
            const rota = rotaDoLead(origem, fonte, canal)
            const temCamp = txt(l, 'campanha') !== '' || txt(l, 'anuncio_id') !== ''
            if (rota === null) semOrigem++
            else if (rota === '') semRota++
            else {
              por[rota].n++
              if (temCamp) por[rota].camp++
            }
            if (o.amostra) {
              const chave = rota === null ? 'nula' : rota || 'sem_rota'
              const destino = !jaNaAmostra[chave] ? amostra : extras
              jaNaAmostra[chave] = true
              if (destino.length < o.amostra) {
                destino.push({
                  id: l.id,
                  origem: origem,
                  tem_campanha: txt(l, 'campanha') !== '',
                  tem_anuncio_id: txt(l, 'anuncio_id') !== '',
                  tem_anuncio_fonte: fonte !== '',
                  canal_atendimento: canal,
                  rota: rota === null ? 'origem_nao_registrada' : rota || 'sem_rota',
                })
              }
            }
          }
          if (rs.length < 500) break
        }
        // vendas aceitas em 30 dias (Meta: enviada com meta_event_id; Google: 'enviado')
        var metaOk = 0
        var googleOk = 0
        const empDoLead = {}
        const convs = app.findRecordsByFilter(
          'conversion_events',
          'fixture=' +
            fx +
            " && ((enviado_em != '' && enviado_em >= '" +
            desde30 +
            "') || (enviado_google_em != '' && enviado_google_em >= '" +
            desde30 +
            "'))",
          '',
          5000,
          0,
        )
        for (const c of convs) {
          const leadId = txt(c, 'lead_id')
          if (o.lote && !idsLote[leadId]) continue
          var ce = txt(c, 'empresa')
          if (ce === '') {
            if (empDoLead[leadId] === undefined) {
              try {
                empDoLead[leadId] = txt(app.findRecordById('crm_leads', leadId), 'empresa')
              } catch (xL) {
                empDoLead[leadId] = ''
              }
            }
            ce = empDoLead[leadId]
          }
          if (ce !== emp) continue
          const est = txt(c, 'estado')
          if (
            (est === 'sent' || est === 'enviado') &&
            txt(c, 'meta_event_id') !== '' &&
            txt(c, 'enviado_em') >= desde30
          )
            metaOk++
          if (txt(c, 'estado_google') === 'enviado' && txt(c, 'enviado_google_em') >= desde30)
            googleOk++
        }
        if (o.falhar) throw new Error('falha simulada pela prova (fixture)')
        const comOrigem = total - semOrigem
        const res = {
          empresa: emp,
          calculado_em: pbData(agoraMs),
          geral: {
            leads_7d: total,
            leads_com_origem: comOrigem,
            sem_origem: semOrigem,
            sem_rota: semRota,
            pct_origem: pct(comOrigem, total),
          },
          rotas: {},
          amostra: o.amostra ? amostra.concat(extras).slice(0, o.amostra) : [],
        }
        const col = o.gravar ? app.findCollectionByNameOrId('instrumentacao_rotas') : null
        for (const rt of ROTAS) {
          const n = por[rt]
          const conv = rt === 'meta_ads' ? metaOk : rt === 'google_ads' ? googleOk : 0
          const r0 = linha(app, empQ, rt)
          const nn = {
            calculado: true,
            leads_7d: n.n,
            pct_campanha: PAGAS[rt] ? pct(n.camp, n.n) : 0,
            conversoes_30d: conv,
            manual: (r0 && lerJ(r0.get('manual'))) || {},
          }
          var d = null
          if (o.gravar) {
            const r = r0 || new Record(col)
            r.set('empresa', empQ)
            r.set('rota', rt)
            r.set('fixture', !!o.fixture)
            r.set('leads_7d', n.n)
            r.set('leads_com_campanha', PAGAS[rt] ? n.camp : 0)
            r.set('pct_campanha', nn.pct_campanha)
            r.set('conversoes_30d', conv)
            r.set('pct_origem', res.geral.pct_origem)
            r.set('calculado_em', res.calculado_em)
            if (!r0) r.set('manual', JSON.stringify({}))
            d = aplicarEstado(r, rt, nn, agoraMs)
            app.save(r)
          } else {
            d = derivar(rt, nn, agoraMs)
          }
          res.rotas[rt] = {
            leads_7d: n.n,
            leads_com_campanha: PAGAS[rt] ? n.camp : 0,
            pct_campanha: nn.pct_campanha,
            conversoes_30d: conv,
            estado: d.estado,
            acao_sugerida: d.acao_sugerida,
          }
        }
        if (o.gravar) {
          const g0 = linha(app, empQ, 'geral')
          const g = g0 || new Record(col)
          g.set('empresa', empQ)
          g.set('rota', 'geral')
          g.set('fixture', !!o.fixture)
          g.set('leads_7d', total)
          g.set('leads_com_origem', comOrigem)
          g.set('sem_origem', semOrigem)
          g.set('sem_rota', semRota)
          g.set('pct_origem', res.geral.pct_origem)
          g.set('calculado_em', res.calculado_em)
          g.set('estado', '')
          if (!g0) g.set('manual', JSON.stringify({}))
          app.save(g)
        }
        return res
      }
      // falha: mantém o último cálculo e só registra quando e por quê falhou
      const marcarFalha = (app, emp, erro) => {
        try {
          const empQ = String(emp).replace(/'/g, '')
          var g = linha(app, empQ, 'geral')
          if (!g) {
            g = new Record(app.findCollectionByNameOrId('instrumentacao_rotas'))
            g.set('empresa', empQ)
            g.set('rota', 'geral')
            g.set('manual', JSON.stringify({}))
          }
          g.set('ultima_falha_em', pbData(Date.now()))
          g.set('ultima_falha', String(erro || '').slice(0, 300))
          app.save(g)
        } catch (xF) {}
      }
      return {
        ROTAS: ROTAS,
        NOME_ROTA: NOME_ROTA,
        ITENS: ITENS,
        NOME_ITEM: NOME_ITEM,
        lerJ: lerJ,
        txt: txt,
        pbData: pbData,
        linha: linha,
        nums: nums,
        derivar: derivar,
        aplicarEstado: aplicarEstado,
        calcularEmpresa: calcularEmpresa,
        marcarFalha: marcarFalha,
      }
    })()
    // ===== fim do bloco de cálculo =====
    var idHaisan = ''
    try {
      const hs = $app.findRecordsByFilter('empresas', "apelido='Haisan'", '', 1, 0)
      if (hs.length > 0) idHaisan = hs[0].id
    } catch (eH) {}
    if (idHaisan === '') return e.json(404, { ok: false, erro: 'empresa Haisan não encontrada' })
    // só leitura: gravar=false
    const r = INSTR.calcularEmpresa($app, idHaisan, { fixture: false, gravar: false, amostra: 5 })
    return e.json(200, {
      ok: true,
      simulado_sem_gravar: true,
      geral: r.geral,
      rotas: r.rotas,
      amostra: r.amostra,
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'GET',
  '/backend/v1/fixtures/elenco/instrumentacao/estado',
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
    const contar = (col, filtro) => {
      try {
        return $app.findRecordsByFilter(col, filtro, '', 500, 0).length
      } catch (x) {
        return -1
      }
    }
    return e.json(200, {
      ok: true,
      leads: contar(
        'crm_leads',
        "empresa='" + idTeste + "' && fixture=true && origem_import='prova-4-005'",
      ),
      conversoes: contar('conversion_events', "fixture=true && dedupe_key~'prova-4-005'"),
      linhas: contar('instrumentacao_rotas', "empresa='" + idTeste + "'"),
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/instrumentacao/limpar',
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
    const body = e.requestInfo().body || {}
    const apagar = (col, filtro) => {
      var n = 0
      try {
        const rs = $app.findRecordsByFilter(col, filtro, '', 500, 0)
        for (const r of rs) {
          $app.delete(r)
          n++
        }
      } catch (x) {
        return n === 0 ? -1 : n
      }
      return n
    }
    const r = {
      conversoes: apagar(
        'conversion_events',
        "fixture=true && empresa='" + idTeste + "' && dedupe_key~'prova-4-005'",
      ),
    }
    if (body.apenas !== 'conversoes') {
      r.leads = apagar(
        'crm_leads',
        "empresa='" + idTeste + "' && fixture=true && origem_import='prova-4-005'",
      )
      r.linhas = apagar('instrumentacao_rotas', "empresa='" + idTeste + "' && fixture=true")
      // linha criada sem o campo fixture (não deve existir; garantia)
      r.linhas_sem_flag = apagar('instrumentacao_rotas', "empresa='" + idTeste + "'")
    }
    return e.json(200, { ok: true, apagados: r })
  },
  $apis.requireAuth(),
)
