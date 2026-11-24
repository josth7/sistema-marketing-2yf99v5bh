/// <reference path="../pb_data/types.d.ts" />
/**
 * Checklist de UTM e pixel por rota de captura (SPEC-4-005, 23/11).
 *
 *   GET  /backend/v1/instrumentacao/rotas           → cinco rotas + linha geral + padrão de UTM
 *        (read_metrics; a agência só vê)
 *   POST /backend/v1/instrumentacao/rotas/conferir  → { rota, item, nota } marca a conferência
 *        manual (manage_criteria): grava quem e quando e recalcula o estado da rota
 *   cron instrumentacao_rotas_diario (09:30 UTC = 06:30 de Brasília, depois da
 *        ingestão da Meta): para cada empresa ativa, olha os últimos 7 dias de
 *        crm_leads (na TESTE só fixture=true, nas outras só fixture=false) e as
 *        vendas aceitas em 30 dias de conversion_events, e grava o resumo da rota.
 *        Só lê leads e vendas; não altera lead nem envia nada. Falha → mantém o
 *        último cálculo e registra a falha na linha `geral`.
 *
 * Lead sem `origem` conta como "origem não registrada" e não entra em rota.
 * Rollback: desligar o cron e tirar /rotas-captura do menu (wa_sessao.js).
 */

routerAdd(
  'GET',
  '/backend/v1/instrumentacao/rotas',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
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
    // ---------- empresa ativa (CA-3-88, mesmo padrão do CRM) ----------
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
      } else {
        const esW = $app.findRecordsByFilter('empresas', 'ativa=true', '', 1, 0)
        if (esW.length > 0) empresaAtiva = esW[0].id
      }
    } catch (eEmpW) {}
    if (empresaAtiva === '') {
      return e.json(403, { ok: false, erro: 'sem empresa definida para este acesso' })
    }
    empresaAtiva = empresaAtiva.replace(/'/g, '')
    // ---------- permissões (padrão SPEC-4-003): ver = read_metrics; marcar = manage_criteria ----------
    var podeVer = false
    var podeMarcar = false
    try {
      const hojeP = new Date().toISOString().slice(0, 10)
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
        const aP = INSTR.lerJ(gP.get('actions')) || [],
          scP = INSTR.lerJ(gP.get('scope_accounts')) || [],
          papelP = String(gP.get('role') || '')
        if (
          papelP === 'management' ||
          papelP === 'gestao' ||
          (Array.isArray(scP) && scP.indexOf('*') >= 0)
        ) {
          podeVer = true
          podeMarcar = true
        }
        if (Array.isArray(aP) && aP.indexOf('read_metrics') >= 0) podeVer = true
        if (Array.isArray(aP) && aP.indexOf('manage_criteria') >= 0) {
          podeVer = true
          podeMarcar = true
        }
      }
    } catch (eP) {}
    // visão de uma linha para a tela (sem nada sensível)
    const vista = (rt, r) => {
      const n = INSTR.nums(r)
      const d = r ? null : INSTR.derivar(rt, n, Date.now())
      const itens = []
      for (const it of INSTR.ITENS[rt] || []) {
        const m = n.manual[it] || {}
        itens.push({
          item: it,
          nome: INSTR.NOME_ITEM[it],
          conferido_por: String(m.conferido_por || ''),
          conferido_por_nome: String(m.conferido_por_nome || ''),
          conferido_em: String(m.conferido_em || ''),
          nota: String(m.nota || ''),
        })
      }
      return {
        rota: rt,
        nome: INSTR.NOME_ROTA[rt],
        estado: r ? INSTR.txt(r, 'estado') : d.estado,
        motivos: r ? INSTR.lerJ(r.get('motivos')) || [] : d.motivos,
        acao_sugerida: r ? INSTR.txt(r, 'acao_sugerida') : d.acao_sugerida,
        leads_7d: n.leads_7d,
        leads_com_campanha: r ? Number(r.get('leads_com_campanha') || 0) : 0,
        pct_campanha: n.pct_campanha,
        conversoes_30d: n.conversoes_30d,
        confere_campanha: rt === 'meta_ads' || rt === 'google_ads',
        confere_conversao: rt === 'meta_ads' || rt === 'google_ads',
        calculado: n.calculado,
        calculado_em: r ? INSTR.txt(r, 'calculado_em') : '',
        vermelho_desde: r ? INSTR.txt(r, 'vermelho_desde') : '',
        manual: n.manual,
        itens_manuais: itens,
      }
    }
    if (!podeVer) {
      return e.json(403, {
        ok: false,
        erro: 'sem permissão para ver as rotas de captura (read_metrics)',
      })
    }
    const rotas = []
    for (const rt of INSTR.ROTAS) rotas.push(vista(rt, INSTR.linha($app, empresaAtiva, rt)))
    const g = INSTR.linha($app, empresaAtiva, 'geral')
    const calcEm = g ? INSTR.txt(g, 'calculado_em') : ''
    const falhaEm = g ? INSTR.txt(g, 'ultima_falha_em') : ''
    const calcMs = Date.parse(calcEm.replace(' ', 'T'))
    return e.json(200, {
      ok: true,
      empresa: empresaAtiva,
      calculado_em: calcEm,
      ultima_falha_em: falhaEm,
      falhou_depois_do_calculo: falhaEm !== '' && falhaEm > calcEm,
      desatualizado: calcEm === '' || isNaN(calcMs) || Date.now() - calcMs > 26 * 3600000,
      geral: {
        leads_7d: g ? Number(g.get('leads_7d') || 0) : 0,
        leads_com_origem: g ? Number(g.get('leads_com_origem') || 0) : 0,
        sem_origem: g ? Number(g.get('sem_origem') || 0) : 0,
        sem_rota: g ? Number(g.get('sem_rota') || 0) : 0,
        pct_origem: g ? Number(g.get('pct_origem') || 0) : 0,
      },
      rotas: rotas,
      padrao_utm: [
        { campo: 'utm_source', valores: 'meta | google | site | instagram | whatsapp' },
        { campo: 'utm_medium', valores: 'paid_social | cpc | organic | referral' },
        {
          campo: 'utm_campaign',
          valores: 'nome da campanha no gerenciador, sem acento e com hífen',
        },
        { campo: 'utm_content', valores: 'id do anúncio' },
      ],
      pode_marcar: podeMarcar,
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/instrumentacao/rotas/conferir',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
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
    // ---------- empresa ativa (CA-3-88, mesmo padrão do CRM) ----------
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
      } else {
        const esW = $app.findRecordsByFilter('empresas', 'ativa=true', '', 1, 0)
        if (esW.length > 0) empresaAtiva = esW[0].id
      }
    } catch (eEmpW) {}
    if (empresaAtiva === '') {
      return e.json(403, { ok: false, erro: 'sem empresa definida para este acesso' })
    }
    empresaAtiva = empresaAtiva.replace(/'/g, '')
    // ---------- permissões (padrão SPEC-4-003): ver = read_metrics; marcar = manage_criteria ----------
    var podeVer = false
    var podeMarcar = false
    try {
      const hojeP = new Date().toISOString().slice(0, 10)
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
        const aP = INSTR.lerJ(gP.get('actions')) || [],
          scP = INSTR.lerJ(gP.get('scope_accounts')) || [],
          papelP = String(gP.get('role') || '')
        if (
          papelP === 'management' ||
          papelP === 'gestao' ||
          (Array.isArray(scP) && scP.indexOf('*') >= 0)
        ) {
          podeVer = true
          podeMarcar = true
        }
        if (Array.isArray(aP) && aP.indexOf('read_metrics') >= 0) podeVer = true
        if (Array.isArray(aP) && aP.indexOf('manage_criteria') >= 0) {
          podeVer = true
          podeMarcar = true
        }
      }
    } catch (eP) {}
    // visão de uma linha para a tela (sem nada sensível)
    const vista = (rt, r) => {
      const n = INSTR.nums(r)
      const d = r ? null : INSTR.derivar(rt, n, Date.now())
      const itens = []
      for (const it of INSTR.ITENS[rt] || []) {
        const m = n.manual[it] || {}
        itens.push({
          item: it,
          nome: INSTR.NOME_ITEM[it],
          conferido_por: String(m.conferido_por || ''),
          conferido_por_nome: String(m.conferido_por_nome || ''),
          conferido_em: String(m.conferido_em || ''),
          nota: String(m.nota || ''),
        })
      }
      return {
        rota: rt,
        nome: INSTR.NOME_ROTA[rt],
        estado: r ? INSTR.txt(r, 'estado') : d.estado,
        motivos: r ? INSTR.lerJ(r.get('motivos')) || [] : d.motivos,
        acao_sugerida: r ? INSTR.txt(r, 'acao_sugerida') : d.acao_sugerida,
        leads_7d: n.leads_7d,
        leads_com_campanha: r ? Number(r.get('leads_com_campanha') || 0) : 0,
        pct_campanha: n.pct_campanha,
        conversoes_30d: n.conversoes_30d,
        confere_campanha: rt === 'meta_ads' || rt === 'google_ads',
        confere_conversao: rt === 'meta_ads' || rt === 'google_ads',
        calculado: n.calculado,
        calculado_em: r ? INSTR.txt(r, 'calculado_em') : '',
        vermelho_desde: r ? INSTR.txt(r, 'vermelho_desde') : '',
        manual: n.manual,
        itens_manuais: itens,
      }
    }
    if (!podeMarcar) {
      return e.json(403, {
        ok: false,
        erro: 'sem permissão para marcar conferência (manage_criteria) — a agência só vê',
      })
    }
    const body = e.requestInfo().body || {}
    const rota = String(body.rota || '')
    const item = String(body.item || '')
    const nota = String(body.nota || '')
      .trim()
      .slice(0, 300)
    if (INSTR.ROTAS.indexOf(rota) < 0 || (INSTR.ITENS[rota] || []).indexOf(item) < 0) {
      return e.json(422, {
        ok: false,
        erro: 'conferência manual inexistente para esta rota',
        validos: INSTR.ITENS,
      })
    }
    var r = INSTR.linha($app, empresaAtiva, rota)
    if (!r) {
      r = new Record($app.findCollectionByNameOrId('instrumentacao_rotas'))
      r.set('empresa', empresaAtiva)
      r.set('rota', rota)
      r.set(
        'fixture',
        String(e.auth.getString('email') || '')
          .toLowerCase()
          .indexOf('.fixture.') >= 0,
      )
    }
    const manual = INSTR.lerJ(r.get('manual')) || {}
    var nome = ''
    try {
      nome = String(e.auth.getString('name') || '')
    } catch (eN) {}
    manual[item] = {
      conferido_por: e.auth.id,
      conferido_por_nome: nome,
      conferido_em: new Date().toISOString(),
      nota: nota,
    }
    r.set('manual', JSON.stringify(manual))
    const n = INSTR.nums(r)
    n.manual = manual
    INSTR.aplicarEstado(r, rota, n, Date.now())
    $app.save(r)
    console.log('instrumentacao: conferencia ' + rota + '/' + item + ' marcada por ' + e.auth.id)
    return e.json(200, { ok: true, rota: vista(rota, r) })
  },
  $apis.requireAuth(),
)

cronAdd('instrumentacao_rotas_diario', '30 9 * * *', () => {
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
        if (Array.isArray(r) && r.length > 0 && typeof r[0] === 'number') return JSON.parse(utf8(r))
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
  var ok = 0
  var falhas = 0
  var empresas = []
  try {
    empresas = $app.findRecordsByFilter('empresas', 'ativa=true', '', 50, 0)
  } catch (e0) {
    console.log('instrumentacao: nao leu empresas -> ' + String(e0).slice(0, 150))
    return
  }
  for (const emp of empresas) {
    const ehTeste = String(emp.get('apelido') || '') === 'TESTE'
    try {
      const r = INSTR.calcularEmpresa($app, emp.id, { fixture: ehTeste, gravar: true })
      ok++
      console.log(
        'instrumentacao: empresa ' +
          emp.id +
          ' leads7d=' +
          r.geral.leads_7d +
          ' sem_origem=' +
          r.geral.sem_origem,
      )
    } catch (eC) {
      falhas++
      INSTR.marcarFalha($app, emp.id, String(eC))
      console.log('instrumentacao: falhou empresa ' + emp.id + ' -> ' + String(eC).slice(0, 200))
    }
  }
  console.log('instrumentacao: calculo diario ok=' + ok + ' falhas=' + falhas)
})
