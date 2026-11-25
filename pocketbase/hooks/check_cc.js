/// <reference path="../pb_data/types.d.ts" />
/**
 * O QUE O CRM SABE DA CAMPANHA HOJE? (24/11)
 *
 * O dono quer ver, no CRM, o NOME DA CAMPANHA além da origem.
 *
 * Aqui se vê:
 *   1. o campo `campanha` de `crm_leads` — quantos preenchidos, e exemplos;
 *   2. `anuncio_id` — quantos leads têm o id do anúncio da Meta;
 *   3. as métricas de Meta que temos por campanha, para poder casar pelo id;
 *   4. se algum `anuncio_id` casa com alguma campanha das métricas.
 *
 * Só leitura.
 *
 * GET /backend/v1/check/campo-campanha
 */
routerAdd(
  'GET',
  '/backend/v1/check/campo-campanha',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    const app = $app
    const out = { ok: true, amostras: [], casamentos: [] }

    // ---------- 1. leads: campanha e anuncio_id ----------
    var leads = []
    try {
      leads = app.findRecordsByFilter(
        app.findCollectionByNameOrId('crm_leads'),
        'fixture=false',
        '-created',
        3000,
        0,
      )
    } catch (e0) {}

    var comCampanha = 0
    var comAnuncio = 0
    const anuncios = {}
    for (const l of leads) {
      const c = String(l.get('campanha') || '')
      const a = String(l.get('anuncio_id') || '')
      if (c !== '') comCampanha++
      if (a !== '') {
        comAnuncio++
        anuncios[a] = (anuncios[a] || 0) + 1
        if (out.amostras.length < 8) {
          out.amostras.push({
            nome: String(l.get('nome') || '').slice(0, 18),
            origem: String(l.get('origem') || ''),
            campanha: c.slice(0, 40),
            anuncio_id: a.slice(0, 24),
            anuncio_fonte: String(l.get('anuncio_fonte') || '').slice(0, 20),
          })
        }
      }
    }
    out.leads = {
      total: leads.length,
      com_campanha: comCampanha,
      com_anuncio_id: comAnuncio,
      anuncios_distintos: Object.keys(anuncios).length,
    }

    // ---------- 2. campanhas que as métricas conhecem ----------
    const campanhasMetrica = {}
    try {
      for (const m of app.findRecordsByFilter(
        app.findCollectionByNameOrId('metricas_diarias'),
        "canal='meta_ads'",
        '-data',
        400,
        0,
      )) {
        const id = String(m.get('campanha_id') || '')
        const nome = String(m.get('campanha_nome') || '')
        if (id !== '' && nome !== '') campanhasMetrica[id] = nome.slice(0, 40)
      }
    } catch (e1) {}
    out.campanhas_nas_metricas = Object.keys(campanhasMetrica).length
    out.nomes_metricas = []
    for (const k in campanhasMetrica) out.nomes_metricas.push(campanhasMetrica[k])

    // ---------- 3. o anuncio_id casa com campanha_id? ----------
    var casou = 0
    for (const a in anuncios) {
      const nome = campanhasMetrica[a]
      if (nome !== undefined) {
        casou++
        out.casamentos.push({ anuncio_id: a.slice(0, 20), campanha: nome, leads: anuncios[a] })
      }
    }
    out.casou = casou
    out.diagnostico =
      comAnuncio === 0
        ? 'Nenhum lead tem anuncio_id — o webhook nao gravou (ou os leads sao organicos).'
        : casou > 0
          ? 'O anuncio_id CASA com o id da campanha nas metricas: da para preencher o nome.'
          : 'O anuncio_id e o id do ANUNCIO, e as metricas guardam o id da CAMPANHA: nao casam direto.'

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
