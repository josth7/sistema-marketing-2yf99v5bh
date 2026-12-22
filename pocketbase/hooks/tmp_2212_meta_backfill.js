/// <reference path="../pb_data/types.d.ts" />
/**
 * BACKFILL TEMPORÁRIO (22/12/2026) — preenche `resultados` da Meta nos dias que
 * ainda estavam com 0 (antes de o hook passar a ler o campo `results`).
 * GET /backend/v1/tmp-meta-backfill?since=2026-11-01&until=2026-12-14
 * Só atualiza registros existentes (metricas_diarias, canal meta_ads, natureza pago).
 * Removido no mesmo dia (stub).
 */
routerAdd('GET', '/backend/v1/tmp-meta-backfill', (e) => {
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

  const since = String(e.request.url.query().get('since') || '2026-11-01')
  const until = String(e.request.url.query().get('until') || '2026-12-14')
  const url =
    'https://graph.facebook.com/v26.0/act_' +
    conta +
    '/insights?level=campaign&time_increment=1&time_range=' +
    encodeURIComponent(JSON.stringify({ since: since, until: until })) +
    '&fields=' +
    encodeURIComponent('campaign_id,campaign_name,spend,results') +
    '&limit=100&access_token=' +
    encodeURIComponent(token)
  const res = $http.send({ url: url, method: 'GET', timeout: 60 })
  if (res.statusCode !== 200) {
    return e.json(200, {
      ok: false,
      status: res.statusCode,
      erro: res.json && res.json.error ? res.json.error : String(res.body || '').slice(0, 300),
    })
  }
  const j = res.json || {}
  const col = $app.findCollectionByNameOrId('metricas_diarias')
  let atualizados = 0
  let semRegistro = 0
  let semResultado = 0
  for (const r of j.data || []) {
    const dia = String(r.date_start || '')
    const cid = String(r.campaign_id || '')
    if (!dia || !cid) continue
    let valor = null
    const lista = r.results || []
    for (const item of lista) {
      const vals = item.values || []
      for (const v of vals) {
        const aw = v.attribution_windows
        let padrao = false
        if (Array.isArray(aw)) {
          for (const w of aw) if (String(w) === 'default') padrao = true
        } else if (aw && String(aw) === 'default') padrao = true
        if (padrao || vals.length === 1) {
          const n = Number(v.value)
          valor = isNaN(n) ? null : n
        }
      }
    }
    if (valor === null) {
      semResultado++
      continue
    }
    const filtro =
      "canal='meta_ads' && campanha_id='" +
      cid +
      "' && data >= '" +
      dia +
      " 00:00:00' && data <= '" +
      dia +
      " 23:59:59.999Z'"
    let cand = []
    try {
      cand = $app.findRecordsByFilter(col, filtro, '', 5, 0)
    } catch (eF) {}
    let rec = null
    for (const c of cand) {
      if (String(c.get('data')).slice(0, 10) === dia) {
        rec = $app.findRecordById(col, c.id)
        break
      }
    }
    if (!rec) {
      semRegistro++
      continue
    }
    if (String(rec.get('natureza')) !== 'pago') continue
    try {
      rec.set('resultados', valor)
      rec.set('result_type', 'conversoes')
      $app.save(rec)
      atualizados++
    } catch (eS) {
      console.log('backfill: save falhou ' + cid + ' ' + dia + ' -> ' + String(eS).slice(0, 120))
    }
  }
  return e.json(200, {
    ok: true,
    since: since,
    until: until,
    linhas: (j.data || []).length,
    atualizados: atualizados,
    semRegistro: semRegistro,
    semResultado: semResultado,
  })
})
