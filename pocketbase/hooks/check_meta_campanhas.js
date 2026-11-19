/// <reference path="../pb_data/types.d.ts" />
/**
 * GET /backend/v1/check/meta-campanhas — SÓ LEITURA.
 *
 * Lista as campanhas da conta Meta da empresa ativa (status real: ACTIVE,
 * PAUSED, etc.) usando o MESMO token de segredo que a ingestão usa.
 * Motivo: o conector Meta do Maestro está bloqueado (code 200) e o sistema
 * ingere normalmente — a leitura tem de vir pelo token do app.
 */
routerAdd('GET', '/backend/v1/check/meta-campanhas', (e) => {
  if (!e.auth) return e.json(401, { ok: false })

  // empresa ativa (X-Empresa), com queda para a mais antiga
  var idEmp = ''
  try {
    var pedida = String(e.request.header.get('X-Empresa') || '')
    if (pedida !== '') idEmp = pedida
  } catch (e0) {}
  if (idEmp === '') {
    try {
      const es = $app.findRecordsByFilter('empresas', 'ativa=true', 'created', 1, 0)
      if (es.length > 0) idEmp = es[0].id
    } catch (e1) {}
  }

  var nomeToken = ''
  var nomeConta = ''
  if (idEmp !== '') {
    try {
      const emp = $app.findRecordById('empresas', idEmp)
      nomeToken = String(emp.get('meta_token_segredo') || '')
      nomeConta = String(emp.get('meta_conta_segredo') || '')
    } catch (e2) {}
  }
  var token = ''
  var conta = ''
  if (nomeToken !== '') {
    try {
      token = $secrets.get(nomeToken) || ''
    } catch (e3) {}
  }
  if (nomeConta !== '') {
    try {
      conta = $secrets.get(nomeConta) || ''
    } catch (e4) {}
  }
  if (token === '') {
    try {
      token = $secrets.get('META_ACCESS_TOKEN') || ''
    } catch (e5) {}
  }
  if (conta === '') {
    try {
      conta = $secrets.get('META_ACCOUNT_ID') || ''
    } catch (e6) {}
  }
  conta = String(conta).replace(/^act_/i, '')
  if (token === '' || conta === '') {
    return e.json(503, { ok: false, erro: 'segredos da Meta ausentes' })
  }

  const url =
    'https://graph.facebook.com/v26.0/act_' +
    conta +
    '/campaigns?fields=id,name,status,effective_status,objective,daily_budget,lifetime_budget,created_time,updated_time,start_time,stop_time' +
    '&limit=200&access_token=' +
    encodeURIComponent(token)

  const res = $http.send({ url: url, method: 'GET', timeout: 40 })
  if (res.statusCode !== 200) {
    return e.json(502, { ok: false, status: res.statusCode, erro: 'meta recusou' })
  }
  const j = res.json || {}
  const lista = []
  for (const c of j.data || []) {
    lista.push({
      id: String(c.id || ''),
      nome: String(c.name || ''),
      status: String(c.status || ''),
      efetivo: String(c.effective_status || ''),
      objetivo: String(c.objective || ''),
      orcamento_dia: c.daily_budget ? Number(c.daily_budget) / 100 : null,
      criada: String(c.created_time || ''),
      atualizada: String(c.updated_time || ''),
    })
  }
  // Conjuntos de anuncios: e aqui que vive o que a campanha OTIMIZA
  // (optimization_goal), para onde entrega (destination_type), quanto gasta por
  // dia e o fato promovido. Sem isso "objetivo" fica so no rotulo do funil.
  const conjuntos = []
  try {
    const urlC =
      'https://graph.facebook.com/v26.0/act_' +
      conta +
      '/adsets?fields=id,name,campaign_id,status,effective_status,optimization_goal,destination_type,daily_budget,lifetime_budget,billing_event,promoted_object,start_time,targeting,attribution_spec&limit=300&access_token=' +
      encodeURIComponent(token)
    const resC = $http.send({ url: urlC, method: 'GET', timeout: 40 })
    const jc = resC.json || {}
    for (const a of jc.data || []) {
      conjuntos.push({
        id: String(a.id || ''),
        nome: String(a.name || ''),
        campanha_id: String(a.campaign_id || ''),
        status: String(a.status || ''),
        efetivo: String(a.effective_status || ''),
        otimiza: String(a.optimization_goal || ''),
        destino: String(a.destination_type || ''),
        cobranca: String(a.billing_event || ''),
        orcamento_dia: a.daily_budget ? Number(a.daily_budget) / 100 : null,
        orcamento_total: a.lifetime_budget ? Number(a.lifetime_budget) / 100 : null,
        iniciado: String(a.start_time || ''),
        promovido: a.promoted_object || null,
        segmentacao: a.targeting || null,
        atribuicao: a.attribution_spec || null,
      })
    }
  } catch (eC) {}

  // Anuncios (as pecas): mostra o que DIFERE entre campanhas que tem o mesmo objetivo
  const anuncios = []
  try {
    const urlA =
      'https://graph.facebook.com/v26.0/act_' +
      conta +
      '/ads?fields=id,name,campaign_id,adset_id,status,effective_status,created_time,creative{id,name,title,body,call_to_action_type,object_story_spec}&limit=300&access_token=' +
      encodeURIComponent(token)
    const resA = $http.send({ url: urlA, method: 'GET', timeout: 40 })
    const ja = resA.json || {}
    for (const d of ja.data || []) {
      const cr = d.creative || {}
      anuncios.push({
        id: String(d.id || ''),
        nome: String(d.name || ''),
        campanha_id: String(d.campaign_id || ''),
        conjunto_id: String(d.adset_id || ''),
        status: String(d.status || ''),
        efetivo: String(d.effective_status || ''),
        criado: String(d.created_time || ''),
        criativo_id: String(cr.id || ''),
        titulo: String(cr.title || ''),
        corpo: String(cr.body || ''),
        cta: String(cr.call_to_action_type || ''),
      })
    }
  } catch (eA) {}

  const ativas = []
  for (const c of lista) {
    if (c.efetivo === 'ACTIVE') ativas.push(c)
  }
  return e.json(200, {
    ok: true,
    conta: conta,
    total: lista.length,
    ativas: ativas.length,
    campanhas: lista,
    conjuntos: conjuntos,
    anuncios: anuncios,
  })
})
