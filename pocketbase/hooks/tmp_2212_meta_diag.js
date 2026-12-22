/// <reference path="../pb_data/types.d.ts" />
/**
 * SONDA TEMPORÁRIA (22/12/2026) — só para ver o formato de `actions` e
 * `objective_results` na Meta antes de mexer na ingestão. Removida no mesmo dia.
 * GET /backend/v1/tmp-meta-diag?v=1&since=2026-12-20&until=2026-12-22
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

  const v = String(e.request.url.query().get('v') || '1')
  const since = String(e.request.url.query().get('since') || '2026-12-20')
  const until = String(e.request.url.query().get('until') || '2026-12-22')
  const base = 'campaign_id,campaign_name,objective,spend,impressions,reach,clicks'
  const campos =
    v === '1'
      ? base + ',actions'
      : v === '2'
        ? base + ',actions,action_values,conversions,cost_per_action_type'
        : v === '3'
          ? base + ',actions,objective_results,optimization_goal'
          : base + ',actions,cost_per_action_type,conversions'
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
      v: v,
      erro: res.json && res.json.error ? res.json.error : String(res.body || '').slice(0, 300),
    })
  }
  const j = res.json || {}
  const linhas = j.data || []
  const saida = []
  for (const r of linhas) {
    if (v === '2' || v === '4') {
      saida.push({
        data: r.date_start,
        campanha: r.campaign_name,
        objetivo: r.objective,
        acoes: r.actions,
        conversions: r.conversions,
        cost_per_action: r.cost_per_action_type,
      })
      continue
    }
    const o = {
      campanha: r.campaign_name || r.campaign_id,
      data: r.date_start,
      gasto: r.spend,
      objetivo: r.objective,
      temActions: r.actions ? r.actions.length : null,
      temObjectiveResults: r.objective_results ? r.objective_results.length : null,
    }
    if (r.actions) {
      const a = []
      for (const x of r.actions) {
        const t = String(x.action_type || '')
        if (
          t.indexOf('lead') >= 0 ||
          t.indexOf('offsite') >= 0 ||
          t.indexOf('onsite_conversion') >= 0 ||
          t.indexOf('messaging') >= 0 ||
          t.indexOf('custom') >= 0
        ) {
          a.push(t + '=' + x.value)
        }
      }
      o.actionsFiltradas = a
    }
    if (r.objective_results) o.objective_results = r.objective_results
    saida.push(o)
  }
  return e.json(200, { ok: true, v: v, status: res.statusCode, n: linhas.length, linhas: saida })
})
