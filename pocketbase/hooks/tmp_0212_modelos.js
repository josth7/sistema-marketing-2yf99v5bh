/// <reference path="../pb_data/types.d.ts" />
/**
 * tmp_0212_modelos — rota TEMPORÁRIA de diagnóstico (consultor, 02/12/2026).
 * Os logs do Skip não abriam; esta rota mostra, SEM telefone, nome ou texto de
 * cliente: os modelos da conta da central e o status na Meta e o estado dos
 * avisos ao vendedor. Com `criar=<nome>` pede à Meta o modelo do aviso
 * (autorizado pelo Rodrigo em 02/12). Sai do ar quando o modelo estiver ligado.
 *
 * Formato da D-API (docs.d-api.cloud, "criar template"): o exemplo das
 * variáveis vai em `bodyExample` (singular). Com `bodyExamples` a Meta recusava
 * na hora, por falta de exemplo — foram 3 recusas em 02/12.
 */
routerAdd('GET', '/backend/v1/tmp/diag-0212', (e) => {
  if (String(e.request.url.query().get('k') || '') !== 'ed15d0e4f09847165d4b534d69469d6f') {
    return e.json(404, { ok: false })
  }
  const out = { ok: true }
  const cen = $app.findRecordsByFilter(
    'whatsapp_conexoes',
    "papel='central' && ativo=true && fixture=false",
    '',
    1,
    0,
  )[0]
  if (!cen) return e.json(200, { ok: false, erro: 'sem central' })
  var chave = ''
  try {
    chave = String($secrets.get(String(cen.get('nome_segredo_chave') || '')) || '')
  } catch (eK) {}
  const base =
    'https://api.d-api.cloud/api/v1/connections/cloud-api/' +
    encodeURIComponent(String(cen.get('session_id') || '')) +
    '/templates'

  // ---------- pedir o modelo do aviso ----------
  const criar = String(e.request.url.query().get('criar') || '')
  // 02/12: versão sem link (o link num campo variável é o suspeito da recusa).
  // 4 variáveis: vendedor, cliente, telefone, assunto. O telefone já fica
  // tocável no WhatsApp do vendedor.
  if (criar === 'aviso_vendedor_curto' || criar === 'aviso_vendedor_curto_mkt') {
    const corpoC = {
      name: criar,
      category: criar === 'aviso_vendedor_curto_mkt' ? 'MARKETING' : 'UTILITY',
      language: 'pt_BR',
      bodyText:
        'Olá, {{1}}! O cliente {{2}} foi encaminhado para você pelo atendimento da Haisan.\n\n' +
        'Telefone: {{3}}\nAssunto: {{4}}\n\n' +
        'Responda o cliente pelo seu WhatsApp assim que possível.',
      bodyExample: ['Fábio', 'Maria Souza', '(41) 99999-0000', 'orçamento de cadeiras'],
    }
    try {
      const rK = $http.send({
        url: base,
        method: 'POST',
        headers: {
          Authorization: chave,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(corpoC),
        timeout: 30,
      })
      var bK = rK.body
      if (Array.isArray(bK)) bK = String.fromCharCode.apply(null, bK)
      return e.json(200, {
        criar: criar,
        http: rK.statusCode,
        resp: String(bK || '').slice(0, 800),
      })
    } catch (eCk) {
      return e.json(200, { criar: criar, erro: String(eCk).slice(0, 300) })
    }
  }
  if (criar === 'aviso_vendedor_lead' || criar === 'aviso_vendedor_lead_mkt') {
    const corpoM = {
      name: criar,
      category: criar === 'aviso_vendedor_lead_mkt' ? 'MARKETING' : 'UTILITY',
      language: 'pt_BR',
      bodyText:
        'Olá, {{1}}! Um novo atendimento foi passado para você.\n\n' +
        'Cliente: {{2}}\nTelefone: {{3}}\nAssunto: {{4}}\n\n' +
        'Para chamar o cliente agora: {{5}}\n\n' +
        'Aviso automático do atendimento Haisan.',
      bodyExample: [
        'Fábio',
        'Maria Souza',
        '(41) 99999-0000',
        'quer orçamento de cadeiras para escritório',
        'https://wa.me/5541999990000',
      ],
    }
    try {
      const rC = $http.send({
        url: base,
        method: 'POST',
        headers: {
          Authorization: chave,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(corpoM),
        timeout: 30,
      })
      var bC = rC.body
      if (Array.isArray(bC)) bC = String.fromCharCode.apply(null, bC)
      return e.json(200, {
        criar: criar,
        http: rC.statusCode,
        resp: String(bC || '').slice(0, 800),
      })
    } catch (eCr) {
      return e.json(200, { criar: criar, erro: String(eCr).slice(0, 300) })
    }
  }

  // ---------- todos os modelos (com status) ----------
  out.central = { modelo_aviso_vendedor: String(cen.get('modelo_aviso_vendedor') || '') }
  try {
    const r = $http.send({
      url: base + '/all',
      method: 'GET',
      headers: { Authorization: chave, Accept: 'application/json' },
      timeout: 25,
    })
    var b = r.body
    if (Array.isArray(b)) b = String.fromCharCode.apply(null, b)
    var lista = []
    try {
      const j = JSON.parse(String(b || ''))
      lista = j.data || j
      if (!Array.isArray(lista)) lista = []
    } catch (eP) {}
    out.modelos = []
    for (const t of lista) {
      const item = {}
      for (const k in t) {
        if (k === 'body' || k === 'components') continue
        item[k] = typeof t[k] === 'object' ? JSON.stringify(t[k]).slice(0, 300) : t[k]
      }
      out.modelos.push(item)
    }
    if (lista.length === 0) out.modelos_cru = r.statusCode + ' ' + String(b || '').slice(0, 400)
  } catch (eH) {
    out.modelos_erro = String(eH).slice(0, 200)
  }

  // ---------- avisos ao vendedor (últimas 72h) ----------
  try {
    const desde = new Date(Date.now() - 72 * 3600000).toISOString().replace('T', ' ').slice(0, 19)
    const envs = $app.findRecordsByFilter(
      'whatsapp_envios',
      "motivo='aviso_vendedor' && fixture=false && created>='" + desde + "'",
      '',
      2000,
      0,
    )
    const porEstado = {}
    const erros = {}
    for (const v of envs) {
      const k = String(v.get('estado') || '') + '/' + String(v.get('modo') || '')
      porEstado[k] = (porEstado[k] || 0) + 1
      const er = String(v.get('ultimo_erro') || '')
        .replace(/[0-9]{8,}/g, '***')
        .slice(0, 160)
      if (er !== '') erros[er] = (erros[er] || 0) + 1
    }
    out.avisos_72h = { total: envs.length, por_estado: porEstado, erros: erros }
  } catch (eA) {
    out.avisos_erro = String(eA).slice(0, 200)
  }
  return e.json(200, out)
})
