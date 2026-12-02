/// <reference path="../pb_data/types.d.ts" />
/**
 * MCP DO SISTEMA (02/12/2026, consultor).
 *
 * Servidor MCP (Model Context Protocol, transporte HTTP "streamable", sem
 * sessão) para um assistente de IA operar o sistema: o Maestro, o Claude ou
 * qualquer cliente MCP. Endereço: POST /backend/v1/mcp, com o cabeçalho
 * `Authorization: Bearer <token>`. O token é gerado em Administração >
 * Conexão MCP e age com as MESMAS permissões e a MESMA empresa da pessoa dona
 * dele (vendedor só vê os próprios leads; agência só lê; gestão vê a empresa).
 *
 * Ferramentas: listar_empresas, resumo, listar_leads, ver_lead,
 * atualizar_lead, listar_conversas, ver_conversa, responder_conversa,
 * listar_precisa_acao, listar_vendedores, metricas_marketing.
 *
 * Rotas de token (login normal):
 *   GET  /backend/v1/mcp/tokens              → meus tokens (dono vê todos)
 *   POST /backend/v1/mcp/tokens {nome}       → gera um token (aparece uma vez)
 *   POST /backend/v1/mcp/tokens/{id}/revogar → revoga
 *
 * JSVM: cada rota tem os helpers dentro dela (o JSVM não compartilha funções
 * de fora do handler).
 */

// ==================== ENDPOINT MCP ====================
routerAdd('GET', '/backend/v1/mcp', (e) => {
  return e.json(405, {
    jsonrpc: '2.0',
    id: null,
    error: { code: -32000, message: 'use POST (transporte HTTP sem sessão)' },
  })
})

routerAdd('POST', '/backend/v1/mcp', (e) => {
  const VERSOES = ['2025-06-18', '2025-03-26', '2024-11-05']

  function lerL(raw) {
    try {
      if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number') {
        return JSON.parse(String.fromCharCode.apply(null, raw))
      }
      if (typeof raw === 'string') return raw === '' ? [] : JSON.parse(raw)
      return raw || []
    } catch (err) {
      return []
    }
  }
  function erroRpc(id, code, msg, status) {
    return e.json(status || 200, { jsonrpc: '2.0', id: id, error: { code: code, message: msg } })
  }
  function iso(d) {
    return new Date(d).toISOString().replace('T', ' ').slice(0, 19)
  }
  function txt(v) {
    return String(v === null || v === undefined ? '' : v)
  }
  function num(v, padrao, min, max) {
    var n = parseInt(v, 10)
    if (isNaN(n)) n = padrao
    if (n < min) n = min
    if (n > max) n = max
    return n
  }

  var req = {}
  try {
    req = e.requestInfo().body || {}
  } catch (eB) {}
  const id = req.id === undefined ? null : req.id
  const metodo = txt(req.method)

  // notificação (sem id): só confirma
  if (req.id === undefined && metodo.indexOf('notifications/') === 0) {
    try {
      return e.noContent(202)
    } catch (eN) {
      return e.json(202, {})
    }
  }

  // ---------- autenticação pelo token ----------
  var auth = ''
  try {
    auth = txt(e.request.header.get('Authorization'))
  } catch (eA) {}
  const tok = auth.replace(/^Bearer\s+/i, '').trim()
  if (tok === '') return erroRpc(id, -32001, 'falta o token (Authorization: Bearer ...)', 401)
  var regTok = null
  try {
    const hs = $security.sha256(tok)
    const rs = $app.findRecordsByFilter(
      'mcp_tokens',
      "token_hash={:h} && revogado_em=''",
      '',
      1,
      0,
      { h: hs },
    )
    if (rs && rs.length > 0) regTok = rs[0]
  } catch (eT) {}
  if (!regTok) return erroRpc(id, -32001, 'token inválido ou revogado', 401)

  var usuario = null
  try {
    usuario = $app.findRecordById('users', txt(regTok.get('user_id')))
  } catch (eU) {}
  if (!usuario) return erroRpc(id, -32001, 'pessoa do token não existe mais', 401)
  const email = txt(usuario.getString('email')).toLowerCase()
  const ehDono = email === 'anezia@haisan.com.br' || email.indexOf('josth') >= 0

  // ---------- permissões (mesma lógica das telas) ----------
  var acoes = []
  var papeis = []
  var empresasGrant = []
  var escopoTudo = false
  try {
    const gs = $app.findRecordsByFilter(
      'access_grants',
      "user_id={:u} && revoked_at=''",
      '',
      60,
      0,
      { u: usuario.id },
    )
    for (const g of gs) {
      const r = txt(g.get('role'))
      if (r !== '' && papeis.indexOf(r) < 0) papeis.push(r)
      for (const a of lerL(g.get('actions'))) if (acoes.indexOf(txt(a)) < 0) acoes.push(txt(a))
      if (lerL(g.get('scope_accounts')).indexOf('*') >= 0) escopoTudo = true
      const em = txt(g.get('empresa'))
      if (em !== '' && empresasGrant.indexOf(em) < 0) empresasGrant.push(em)
      for (const x of lerL(g.get('empresas')))
        if (txt(x) !== '' && empresasGrant.indexOf(txt(x)) < 0) empresasGrant.push(txt(x))
    }
  } catch (eG) {}
  if (papeis.length === 0 && !ehDono) return erroRpc(id, -32001, 'pessoa sem acesso ativo', 403)
  const ehAgencia = papeis.indexOf('agencia') >= 0
  const ehGestao =
    ehDono || papeis.indexOf('management') >= 0 || papeis.indexOf('gestao') >= 0 || escopoTudo
  const pode = (a) => ehGestao || acoes.indexOf(a) >= 0
  const podeGravar = (lista) => !ehAgencia && (ehGestao || lista.some((a) => acoes.indexOf(a) >= 0))

  try {
    regTok.set('ultimo_uso_em', new Date().toISOString())
    $app.save(regTok)
  } catch (eUs) {}

  function empresaDe(args) {
    const pedida = txt(args && args.empresa)
    if (pedida !== '') {
      if (ehDono || empresasGrant.indexOf(pedida) >= 0) return pedida
      throw new Error('sem acesso a esta empresa')
    }
    if (empresasGrant.length > 0) return empresasGrant[0]
    try {
      const es = $app.findRecordsByFilter('empresas', 'ativa=true', '', 1, 0)
      if (es.length > 0) return es[0].id
    } catch (eE) {}
    return ''
  }
  function leadVisivel(lead, emp) {
    if (txt(lead.get('empresa')) !== '' && txt(lead.get('empresa')) !== emp) return false
    if (lead.get('fixture') === true) return false
    if (ehGestao || ehAgencia) return true
    return txt(lead.get('owner_id')) === usuario.id
  }
  function resumoLead(l) {
    return {
      id: l.id,
      nome: txt(l.get('nome')),
      telefone: txt(l.get('telefone')),
      etapa: txt(l.get('status')),
      origem: txt(l.get('origem')),
      campanha: txt(l.get('campanha')),
      vendedor: txt(l.get('vendedor_nome')),
      valor: l.get('valor') || 0,
      proximo_contato_em: txt(l.get('proximo_contato_em')),
      criado_em: txt(l.get('created')),
    }
  }

  // ---------- catálogo de ferramentas ----------
  const ETAPAS = [
    'entrada_lead',
    'pre_atendimento_ia',
    'mql',
    'orcamento',
    'negociacao',
    'aguardando_pagamento',
    'venda_realizada',
    'producao',
    'finalizado',
    'descartado',
  ]
  const pEmpresa = {
    type: 'string',
    description: 'id da empresa (opcional; padrão: a empresa da pessoa do token)',
  }
  const FERRAMENTAS = [
    {
      name: 'listar_empresas',
      description: 'Empresas que a pessoa do token pode ver (id e nome).',
      inputSchema: { type: 'object', properties: {} },
    },
    {
      name: 'resumo',
      description:
        'Resumo da operação: leads por etapa nos últimos N dias, conversas esperando resposta e itens em "precisa de ação".',
      inputSchema: {
        type: 'object',
        properties: {
          dias: { type: 'integer', description: 'janela em dias (1 a 365, padrão 30)' },
          empresa: pEmpresa,
        },
      },
    },
    {
      name: 'listar_leads',
      description:
        'Lista leads (clientes) do funil. Vendedor vê só os próprios. Filtros por etapa, texto (nome ou telefone) e dias.',
      inputSchema: {
        type: 'object',
        properties: {
          etapa: { type: 'string', enum: ETAPAS },
          busca: { type: 'string', description: 'parte do nome ou do telefone' },
          dias: { type: 'integer', description: 'só leads criados nos últimos N dias' },
          limite: { type: 'integer', description: '1 a 100, padrão 30' },
          empresa: pEmpresa,
        },
      },
    },
    {
      name: 'ver_lead',
      description: 'Detalhe de um lead, com o resumo da IA e a trilha de eventos recentes.',
      inputSchema: {
        type: 'object',
        properties: { id: { type: 'string' }, empresa: pEmpresa },
        required: ['id'],
      },
    },
    {
      name: 'atualizar_lead',
      description:
        'Muda a etapa, o próximo contato, o valor ou acrescenta uma observação ao lead. Precisa de permissão de alterar leads; vendedor só nos próprios.',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          etapa: { type: 'string', enum: ETAPAS },
          proximo_contato_em: { type: 'string', description: 'data ISO, ex. 2026-12-05T14:00:00Z' },
          valor: { type: 'number' },
          observacao: { type: 'string', description: 'texto que entra na trilha do lead' },
          empresa: pEmpresa,
        },
        required: ['id'],
      },
    },
    {
      name: 'listar_conversas',
      description:
        'Conversas de WhatsApp da empresa, das mais recentes. Com aguardando=true, só as que o cliente falou por último.',
      inputSchema: {
        type: 'object',
        properties: {
          aguardando: { type: 'boolean' },
          limite: { type: 'integer', description: '1 a 100, padrão 30' },
          empresa: pEmpresa,
        },
      },
    },
    {
      name: 'ver_conversa',
      description: 'Últimas mensagens de uma conversa de WhatsApp.',
      inputSchema: {
        type: 'object',
        properties: { id: { type: 'string' }, limite: { type: 'integer' }, empresa: pEmpresa },
        required: ['id'],
      },
    },
    {
      name: 'responder_conversa',
      description:
        'Envia uma mensagem de texto ao cliente pela conversa (fila de envio do sistema). Só quem pode responder pelo sistema; vendedor só nos leads dele. O WhatsApp só entrega texto livre até 24h depois da última mensagem do cliente.',
      inputSchema: {
        type: 'object',
        properties: { id: { type: 'string' }, texto: { type: 'string' }, empresa: pEmpresa },
        required: ['id', 'texto'],
      },
    },
    {
      name: 'listar_precisa_acao',
      description: 'Leads parados que pedem ação da gestão (não resolvidos).',
      inputSchema: {
        type: 'object',
        properties: { limite: { type: 'integer' }, empresa: pEmpresa },
      },
    },
    {
      name: 'listar_vendedores',
      description: 'Vendedores com número de WhatsApp ativo na empresa.',
      inputSchema: { type: 'object', properties: { empresa: pEmpresa } },
    },
    {
      name: 'metricas_marketing',
      description:
        'Soma de gasto, impressões, cliques e resultados dos anúncios por origem (Meta, Google) nos últimos N dias.',
      inputSchema: {
        type: 'object',
        properties: {
          dias: { type: 'integer', description: '1 a 365, padrão 30' },
          empresa: pEmpresa,
        },
      },
    },
  ]

  function executar(nome, args) {
    args = args || {}
    const emp = empresaDe(args)

    if (nome === 'listar_empresas') {
      const out = []
      const es = $app.findRecordsByFilter('empresas', 'ativa=true', '', 50, 0)
      for (const x of es) {
        if (ehDono || empresasGrant.indexOf(x.id) >= 0)
          out.push({ id: x.id, nome: txt(x.get('apelido') || x.get('nome')) })
      }
      return { empresas: out, empresa_padrao: emp }
    }

    if (nome === 'resumo') {
      if (!pode('read_leads')) throw new Error('sem permissão para ver leads')
      const dias = num(args.dias, 30, 1, 365)
      const desde = iso(Date.now() - dias * 86400000)
      var filtro = 'empresa={:emp} && fixture=false && created>={:d}'
      const params = { emp: emp, d: desde }
      if (!ehGestao && !ehAgencia) {
        filtro += ' && owner_id={:u}'
        params.u = usuario.id
      }
      const ls = $app.findRecordsByFilter('crm_leads', filtro, '', 5000, 0, params)
      const porEtapa = {}
      var vendas = 0
      for (const l of ls) {
        const s = txt(l.get('status')) || 'sem_etapa'
        porEtapa[s] = (porEtapa[s] || 0) + 1
        if (s === 'venda_realizada' || s === 'producao' || s === 'finalizado')
          vendas += Number(l.get('valor') || 0)
      }
      var aguardando = 0
      try {
        aguardando = $app.findRecordsByFilter(
          'whatsapp_conversas',
          "empresa={:emp} && fixture=false && interna=false && ultimo_autor='cliente' && ultima_mensagem_em>={:d}",
          '',
          2000,
          0,
          { emp: emp, d: iso(Date.now() - 7 * 86400000) },
        ).length
      } catch (eC) {}
      var precisa = 0
      try {
        precisa = $app.findRecordsByFilter('precisa_acao', 'resolvido=false', '', 2000, 0).length
      } catch (eP) {}
      return {
        empresa: emp,
        dias: dias,
        leads_no_periodo: ls.length,
        leads_por_etapa: porEtapa,
        valor_vendido_no_periodo: vendas,
        conversas_esperando_resposta_7d: aguardando,
        precisa_de_acao_abertos: precisa,
      }
    }

    if (nome === 'listar_leads') {
      if (!pode('read_leads')) throw new Error('sem permissão para ver leads')
      const limite = num(args.limite, 30, 1, 100)
      var f = 'empresa={:emp} && fixture=false'
      const p = { emp: emp }
      if (txt(args.etapa) !== '') {
        f += ' && status={:st}'
        p.st = txt(args.etapa)
      }
      if (txt(args.busca) !== '') {
        f += ' && (nome~{:b} || telefone~{:b})'
        p.b = txt(args.busca).slice(0, 60)
      }
      if (args.dias) {
        f += ' && created>={:d}'
        p.d = iso(Date.now() - num(args.dias, 30, 1, 3650) * 86400000)
      }
      if (!ehGestao && !ehAgencia) {
        f += ' && owner_id={:u}'
        p.u = usuario.id
      }
      const ls = $app.findRecordsByFilter('crm_leads', f, '-created', limite, 0, p)
      return { empresa: emp, total: ls.length, leads: ls.map(resumoLead) }
    }

    if (nome === 'ver_lead') {
      if (!pode('read_leads')) throw new Error('sem permissão para ver leads')
      var l = null
      try {
        l = $app.findRecordById('crm_leads', txt(args.id))
      } catch (eL) {}
      if (!l || !leadVisivel(l, emp)) throw new Error('lead não encontrado')
      const det = resumoLead(l)
      det.email = txt(l.get('email'))
      det.observacoes = txt(l.get('observacoes'))
      det.motivo_perda = txt(l.get('motivo_perda'))
      det.resumo_ia = txt(l.get('ia_resumo'))
      det.nota_ia = l.get('ia_nota') || null
      det.humor_ia = txt(l.get('ia_humor'))
      det.trilha = []
      try {
        const evs = $app.findRecordsByFilter(
          'crm_lead_events',
          'lead_id={:l} && fixture=false',
          '-created',
          20,
          0,
          { l: l.id },
        )
        for (const ev of evs)
          det.trilha.push({
            quando: txt(ev.get('created')),
            tipo: txt(ev.get('tipo')),
            texto: txt(ev.get('texto')).slice(0, 400),
          })
      } catch (eEv) {}
      return det
    }

    if (nome === 'atualizar_lead') {
      if (!podeGravar(['write_leads', 'manage_leads']))
        throw new Error('sem permissão para alterar leads')
      var lu = null
      try {
        lu = $app.findRecordById('crm_leads', txt(args.id))
      } catch (eL2) {}
      if (!lu || !leadVisivel(lu, emp)) throw new Error('lead não encontrado')
      if (!ehGestao && txt(lu.get('owner_id')) !== usuario.id)
        throw new Error('este lead não é seu')
      const mudancas = []
      const colEv = $app.findCollectionByNameOrId('crm_lead_events')
      function evento(tipo, texto) {
        try {
          const ev = new Record(colEv)
          ev.set('lead_id', lu.id)
          ev.set('tipo', tipo)
          ev.set('texto', texto.slice(0, 2000))
          ev.set('user_id', usuario.id)
          ev.set('fixture', false)
          ev.set('empresa', emp)
          ev.set('dedupe_key', 'mcp|' + lu.id + '|' + Date.now() + '|' + $security.randomString(6))
          $app.save(ev)
        } catch (eS) {}
      }
      if (txt(args.etapa) !== '') {
        if (ETAPAS.indexOf(txt(args.etapa)) < 0) throw new Error('etapa inválida')
        const antes = txt(lu.get('status'))
        if (antes !== txt(args.etapa)) {
          lu.set('status', txt(args.etapa))
          lu.set('etapa_manual_em', new Date().toISOString())
          lu.set('etapa_manual_por', usuario.id)
          mudancas.push('etapa: ' + antes + ' → ' + txt(args.etapa))
        }
      }
      if (txt(args.proximo_contato_em) !== '') {
        const d = new Date(txt(args.proximo_contato_em))
        if (isNaN(d.getTime())) throw new Error('data de próximo contato inválida')
        lu.set('proximo_contato_em', d.toISOString())
        mudancas.push('próximo contato: ' + d.toISOString().slice(0, 16))
      }
      if (args.valor !== undefined && args.valor !== null && txt(args.valor) !== '') {
        const v = Number(args.valor)
        if (isNaN(v) || v < 0) throw new Error('valor inválido')
        lu.set('valor', v)
        mudancas.push('valor: ' + v)
      }
      if (mudancas.length > 0) {
        $app.save(lu)
        evento('status', 'Pelo assistente (MCP): ' + mudancas.join('; '))
      }
      if (txt(args.observacao).trim() !== '') {
        evento('nota', 'Pelo assistente (MCP): ' + txt(args.observacao).trim())
        mudancas.push('observação registrada')
      }
      if (mudancas.length === 0) throw new Error('nada para alterar')
      return { ok: true, lead: resumoLead(lu), alteracoes: mudancas }
    }

    if (nome === 'listar_conversas') {
      if (!pode('read_conversas')) throw new Error('sem permissão para ver conversas')
      const limite = num(args.limite, 30, 1, 100)
      var fc = 'empresa={:emp} && fixture=false && interna=false'
      if (args.aguardando === true) fc += " && ultimo_autor='cliente'"
      const cs = $app.findRecordsByFilter(
        'whatsapp_conversas',
        fc,
        '-ultima_mensagem_em',
        limite * 3,
        0,
        { emp: emp },
      )
      const out = []
      for (const c of cs) {
        if (out.length >= limite) break
        if (!ehGestao && !ehAgencia) {
          var donoOk = false
          try {
            if (txt(c.get('lead')) !== '')
              donoOk =
                txt($app.findRecordById('crm_leads', txt(c.get('lead'))).get('owner_id')) ===
                usuario.id
          } catch (eD) {}
          if (!donoOk) continue
        }
        out.push({
          id: c.id,
          cliente: txt(c.get('contato_nome')),
          telefone: txt(c.get('contato_telefone')),
          lead: txt(c.get('lead')),
          ultima_mensagem_em: txt(c.get('ultima_mensagem_em')),
          previa: txt(c.get('ultima_previa')).slice(0, 160),
          quem_falou_por_ultimo: txt(c.get('ultimo_autor')),
          estado: txt(c.get('estado')),
        })
      }
      return { empresa: emp, total: out.length, conversas: out }
    }

    function conversaPermitida(idConv) {
      var c = null
      try {
        c = $app.findRecordById('whatsapp_conversas', txt(idConv))
      } catch (eC2) {}
      if (!c || c.get('fixture') === true) throw new Error('conversa não encontrada')
      if (txt(c.get('empresa')) !== '' && txt(c.get('empresa')) !== emp)
        throw new Error('conversa não encontrada')
      var donoLead = ''
      try {
        if (txt(c.get('lead')) !== '')
          donoLead = txt($app.findRecordById('crm_leads', txt(c.get('lead'))).get('owner_id'))
      } catch (eL3) {}
      return { c: c, ehDoUsuario: donoLead !== '' && donoLead === usuario.id }
    }

    if (nome === 'ver_conversa') {
      if (!pode('read_conversas')) throw new Error('sem permissão para ver conversas')
      const r = conversaPermitida(args.id)
      if (!ehGestao && !ehAgencia && !r.ehDoUsuario) throw new Error('conversa não encontrada')
      const limite = num(args.limite, 30, 1, 100)
      const ms = $app.findRecordsByFilter(
        'whatsapp_mensagens',
        'conexao={:cx} && contato_telefone={:t}',
        '-created',
        limite,
        0,
        { cx: txt(r.c.get('conexao')), t: txt(r.c.get('contato_telefone')) },
      )
      const msgs = []
      for (var i = ms.length - 1; i >= 0; i--) {
        msgs.push({
          quando: txt(ms[i].get('created')),
          direcao: txt(ms[i].get('direcao')),
          autor: txt(ms[i].get('autor')),
          tipo: txt(ms[i].get('tipo')),
          texto: txt(ms[i].get('texto')).slice(0, 1500),
        })
      }
      return {
        id: r.c.id,
        cliente: txt(r.c.get('contato_nome')),
        lead: txt(r.c.get('lead')),
        mensagens: msgs,
      }
    }

    if (nome === 'responder_conversa') {
      if (ehAgencia || !(ehGestao || acoes.indexOf('reply_conversas') >= 0))
        throw new Error('sem permissão para responder pelo sistema')
      const r = conversaPermitida(args.id)
      if (!ehGestao && !r.ehDoUsuario) throw new Error('só o dono do lead responde nesta conversa')
      const texto = txt(args.texto).trim().slice(0, 4000)
      if (texto === '') throw new Error('escreva o texto da mensagem')
      var cx = null
      try {
        cx = $app.findRecordById('whatsapp_conexoes', txt(r.c.get('conexao')))
      } catch (eX) {}
      if (!cx || cx.get('ativo') !== true) throw new Error('número da conversa inativo')
      const destino = txt(r.c.get('contato_telefone')).replace(/\D/g, '')
      if (destino.length < 10) throw new Error('conversa sem telefone válido')
      const env = new Record($app.findCollectionByNameOrId('whatsapp_envios'))
      env.set('lead', txt(r.c.get('lead')))
      env.set('conexao', cx.id)
      env.set('destino_telefone', destino)
      env.set('motivo', 'vendedor_resposta')
      env.set('modo', 'texto')
      env.set('texto', texto)
      env.set('legenda', '')
      env.set('autor_user', usuario.id)
      env.set('criado_por', usuario.id)
      env.set('estado', 'pendente')
      env.set('tentativas', 0)
      env.set('fixture', false)
      env.set('empresa', emp)
      env.set('dedupe_key', 'mcp|' + r.c.id + '|' + Date.now() + '|' + $security.randomString(6))
      $app.save(env)
      return {
        ok: true,
        envio: env.id,
        aviso:
          'na fila de envio; o WhatsApp só entrega texto livre até 24h depois da última mensagem do cliente',
      }
    }

    if (nome === 'listar_precisa_acao') {
      if (!pode('read_leads')) throw new Error('sem permissão para ver leads')
      const limite = num(args.limite, 30, 1, 100)
      const ps = $app.findRecordsByFilter('precisa_acao', 'resolvido=false', '-created', 300, 0)
      const out = []
      for (const pa of ps) {
        if (out.length >= limite) break
        var ld = null
        try {
          ld = $app.findRecordById('crm_leads', txt(pa.get('lead')))
        } catch (eL4) {}
        if (!ld || !leadVisivel(ld, emp)) continue
        out.push({
          id: pa.id,
          motivo: txt(pa.get('motivo')),
          dono_anterior: txt(pa.get('dono_anterior_nome')),
          desde: txt(pa.get('created')),
          lead: resumoLead(ld),
        })
      }
      return { empresa: emp, total: out.length, itens: out }
    }

    if (nome === 'listar_vendedores') {
      const cs = $app.findRecordsByFilter(
        'whatsapp_conexoes',
        "papel='vendedor' && ativo=true && fixture=false && empresa={:emp}",
        '',
        50,
        0,
        { emp: emp },
      )
      const out = []
      for (const c of cs) {
        var nm = txt(c.get('vendedor_nome_publico') || c.get('nome_exibicao'))
        try {
          nm = txt($app.findRecordById('users', txt(c.get('vendedor_user'))).get('name')) || nm
        } catch (eU2) {}
        out.push({
          id_usuario: txt(c.get('vendedor_user')),
          nome: nm,
          numero_final: txt(c.get('numero')).slice(-4),
        })
      }
      return { empresa: emp, vendedores: out }
    }

    if (nome === 'metricas_marketing') {
      if (!pode('read_metrics')) throw new Error('sem permissão para ver métricas')
      const dias = num(args.dias, 30, 1, 365)
      const ms = $app.findRecordsByFilter(
        'metricas_diarias',
        'empresa={:emp} && data>={:d}',
        '',
        20000,
        0,
        { emp: emp, d: iso(Date.now() - dias * 86400000).slice(0, 10) },
      )
      const por = {}
      for (const m of ms) {
        const o = txt(m.get('origem')) || 'outra'
        if (!por[o]) por[o] = { gasto: 0, impressoes: 0, cliques: 0, resultados: 0 }
        por[o].gasto += Number(m.get('gasto') || 0)
        por[o].impressoes += Number(m.get('impressoes') || 0)
        por[o].cliques += Number(m.get('cliques') || 0)
        por[o].resultados += Number(m.get('resultados') || 0)
      }
      for (const k in por) por[k].gasto = Math.round(por[k].gasto * 100) / 100
      return { empresa: emp, dias: dias, por_origem: por }
    }

    throw new Error('ferramenta desconhecida: ' + nome)
  }

  // ---------- JSON-RPC ----------
  if (metodo === 'initialize') {
    const pedida = txt(req.params && req.params.protocolVersion)
    return e.json(200, {
      jsonrpc: '2.0',
      id: id,
      result: {
        protocolVersion: VERSOES.indexOf(pedida) >= 0 ? pedida : VERSOES[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'sistema-marketing-haisan', version: '1.0.0' },
        instructions:
          'Sistema de marketing e vendas (CRM + WhatsApp). Use listar_empresas e resumo para se situar. ' +
          'Você age com as permissões e a empresa da pessoa dona do token. Confirme com a pessoa antes de responder clientes ou mudar etapas.',
      },
    })
  }
  if (metodo === 'ping') return e.json(200, { jsonrpc: '2.0', id: id, result: {} })
  if (metodo === 'tools/list')
    return e.json(200, { jsonrpc: '2.0', id: id, result: { tools: FERRAMENTAS } })
  if (metodo === 'tools/call') {
    const nomeF = txt(req.params && req.params.name)
    const args = (req.params && req.params.arguments) || {}
    try {
      const dados = executar(nomeF, args)
      console.log('mcp: ' + nomeF + ' por ' + email.slice(0, 3) + '***')
      return e.json(200, {
        jsonrpc: '2.0',
        id: id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(dados, null, 2) }],
          isError: false,
        },
      })
    } catch (eX2) {
      return e.json(200, {
        jsonrpc: '2.0',
        id: id,
        result: { content: [{ type: 'text', text: String(eX2.message || eX2) }], isError: true },
      })
    }
  }
  return erroRpc(id, -32601, 'método não suportado: ' + metodo)
})

// ==================== TOKENS ====================
routerAdd(
  'GET',
  '/backend/v1/mcp/tokens',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })
    const email = String(e.auth.getString('email') || '').toLowerCase()
    const ehDono = email === 'anezia@haisan.com.br' || email.indexOf('josth') >= 0
    const filtro = ehDono ? "revogado_em=''" : "user_id={:u} && revogado_em=''"
    const out = []
    try {
      const ts = $app.findRecordsByFilter('mcp_tokens', filtro, '-created', 200, 0, {
        u: e.auth.id,
      })
      for (const t of ts) {
        var dono = ''
        try {
          dono = String($app.findRecordById('users', String(t.get('user_id'))).get('name') || '')
        } catch (eU) {}
        out.push({
          id: t.id,
          nome: String(t.get('nome') || ''),
          prefixo: String(t.get('prefixo') || ''),
          pessoa: dono,
          criado_em: String(t.get('created') || ''),
          ultimo_uso_em: String(t.get('ultimo_uso_em') || ''),
        })
      }
    } catch (eL) {}
    return e.json(200, { ok: true, tokens: out })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/mcp/tokens',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })
    function lerL(raw) {
      try {
        if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number') {
          return JSON.parse(String.fromCharCode.apply(null, raw))
        }
        if (typeof raw === 'string') return raw === '' ? [] : JSON.parse(raw)
        return raw || []
      } catch (err) {
        return []
      }
    }
    const email = String(e.auth.getString('email') || '').toLowerCase()
    const ehDono = email === 'anezia@haisan.com.br' || email.indexOf('josth') >= 0
    var pode = ehDono
    var ehAgencia = false
    try {
      const gs = $app.findRecordsByFilter(
        'access_grants',
        "user_id={:u} && revoked_at=''",
        '',
        60,
        0,
        { u: e.auth.id },
      )
      for (const g of gs) {
        const r = String(g.get('role') || '')
        if (r === 'agencia') ehAgencia = true
        if (r === 'management' || r === 'gestao') pode = true
        if (lerL(g.get('actions')).indexOf('manage_access') >= 0) pode = true
      }
    } catch (eG) {}
    if (!pode || ehAgencia) {
      return e.json(403, { ok: false, erro: 'só a gestão gera token do MCP' })
    }
    var body = {}
    try {
      body = e.requestInfo().body || {}
    } catch (eB) {}
    const nome =
      String(body.nome || 'Assistente')
        .trim()
        .slice(0, 60) || 'Assistente'
    const tok = 'hsn_' + $security.randomString(40)
    try {
      const t = new Record($app.findCollectionByNameOrId('mcp_tokens'))
      t.set('user_id', e.auth.id)
      t.set('nome', nome)
      t.set('token_hash', $security.sha256(tok))
      t.set('prefixo', tok.slice(0, 8))
      $app.save(t)
      return e.json(200, {
        ok: true,
        id: t.id,
        token: tok,
        endereco: '/backend/v1/mcp',
        aviso: 'guarde agora: o token não aparece de novo',
      })
    } catch (eS) {
      return e.json(500, { ok: false, erro: 'não consegui gerar o token' })
    }
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/mcp/tokens/{id}/revogar',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })
    const email = String(e.auth.getString('email') || '').toLowerCase()
    const ehDono = email === 'anezia@haisan.com.br' || email.indexOf('josth') >= 0
    var t = null
    try {
      t = $app.findRecordById('mcp_tokens', e.request.pathValue('id'))
    } catch (eT) {}
    if (!t) return e.json(404, { ok: false, erro: 'token não encontrado' })
    if (!ehDono && String(t.get('user_id')) !== e.auth.id) {
      return e.json(404, { ok: false, erro: 'token não encontrado' })
    }
    t.set('revogado_em', new Date().toISOString())
    $app.save(t)
    return e.json(200, { ok: true })
  },
  $apis.requireAuth(),
)
// fim do mcp.js
