/// <reference path="../pb_data/types.d.ts" />
/**
 * SONDA TEMPORÁRIA (22/12/2026) — formato de resultados da Meta. Removida no mesmo dia.
 * GET /backend/v1/tmp-meta-diag?v=5&since=2026-12-16&until=2026-12-22
 */
routerAdd('GET', '/backend/v1/tmp-meta-diag', (e) => {
  var idEmp = ''
  try {
    const es = $app.findRecordsByFilter('empresas', 'ativa=true', 'created', 1, 0)
    if (es.length > 0) idEmp = es[0].id
  } catch (e1) {}
  var nomeToken = ''
  var nomeConta = ''
  try {
    const emp = $app.findRecordById('empresas', idEmp)
    nomeToken = String(emp.get('meta_token_segredo') || '')
    nomeConta = String(emp.get('meta_conta_segredo') || '')
  } catch (e2) {}
  var token = ''
  var conta = ''
  try {
    if (nomeToken !== '') token = String($secrets.get(nomeToken) || '')
  } catch (e3) {}
  try {
    if (nomeConta !== '') conta = String($secrets.get(nomeConta) || '')
  } catch (e4) {}
  try {
    if (token === '') token = String($secrets.get('META_ACCESS_TOKEN') || '')
  } catch (e5) {}
  try {
    if (conta === '') conta = String($secrets.get('META_ACCOUNT_ID') || '')
  } catch (e6) {}
  conta = String(conta).replace(/^act_/i, '')
  if (!token || !conta) return e.json(200, { ok: false, erro: 'sem segredo' })

  const since = String(e.request.url.query().get('since') || '2026-12-16')
  const until = String(e.request.url.query().get('until') || '2026-12-22')
  const base = 'campaign_id,campaign_name,objective,spend,impressions,reach,clicks'
  const campos = base + ',conversions,results,objective_results,optimization_goal'
  const url =
    'https://graph.facebook.com/v26.0/act_' +
    conta +
    '/insights?level=campaign&time_increment=1&time_range=' +
    encodeURIComponent(JSON.stringify({ since: since, until: until })) +
    '&fields=' +
    encodeURIComponent(campos) +
    '&limit=100&access_token=' +
    encodeURIComponent(token)
  const res = $http.send({ url: url, method: 'GET', timeout: 40 })
  if (res.statusCode !== 200) {
    return e.json(200, {
      ok: false,
      status: res.statusCode,
      erro: res.json && res.json.error ? res.json.error : String(res.body || '').slice(0, 300),
    })
  }
  const j = res.json || {}
  const saida = []
  for (const r of j.data || []) {
    saida.push({
      data: r.date_start,
      campanha: r.campaign_name,
      gasto: r.spend,
      objetivo: r.objective,
      optGoal: r.optimization_goal || null,
      conversions: r.conversions || null,
      results: r.results || null,
      objective_results: r.objective_results || null,
    })
  }
  return e.json(200, { ok: true, n: saida.length, linhas: saida })
})
