/// <reference path="../pb_data/types.d.ts" />
/**
 * LIMPEZA TEMPORÁRIA (22/12/2026) — o backfill gravou `resultados` também em
 * duas linhas antigas cujo objetivo NÃO é lead (OUTCOME_AWARENESS = alcance,
 * LINK_CLICKS = cliques), e marcou result_type 'conversoes' nelas. Corrige:
 * zera resultados/result_type dessas linhas (não são conversão).
 * GET /backend/v1/tmp-meta-limpa
 */
routerAdd('GET', '/backend/v1/tmp-meta-limpa', (e) => {
  const col = $app.findCollectionByNameOrId('metricas_diarias')
  let cand = []
  try {
    cand = $app.findRecordsByFilter(col, "canal='meta_ads' && natureza='pago'", '', 500, 0)
  } catch (e1) {}
  let limpos = 0
  for (const c of cand) {
    const obj = String(c.get('objetivo') || '')
    const rt = String(c.get('result_type') || '')
    const res = c.get('resultados')
    if (rt === 'conversoes' && obj !== 'OUTCOME_LEADS') {
      try {
        const rec = $app.findRecordById(col, c.id)
        rec.set('resultados', null)
        rec.set('result_type', null)
        $app.save(rec)
        limpos++
      } catch (e2) {}
    }
  }
  return e.json(200, { ok: true, limpos: limpos })
})
