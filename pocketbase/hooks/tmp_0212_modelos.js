/// <reference path="../pb_data/types.d.ts" />
/**
 * tmp_0212_modelos — rota TEMPORÁRIA de diagnóstico (consultor, 02/12/2026).
 * Os logs do Skip não abriam; esta rota mostra, SEM telefone, nome ou texto de
 * cliente: os modelos da conta da central e o status na Meta, o estado dos
 * avisos ao vendedor e se as respostas dos vendedores pelo celular chegam.
 * Sai do ar no mesmo dia.
 */
routerAdd('GET', '/backend/v1/tmp/diag-0212', (e) => {
  if (String(e.request.url.query().get('k') || '') !== 'ed15d0e4f09847165d4b534d69469d6f') {
    return e.json(404, { ok: false })
  }
  const out = { ok: true }
  try {
    const cen = $app.findRecordsByFilter(
      'whatsapp_conexoes',
      "papel='central' && ativo=true && fixture=false",
      '',
      1,
      0,
    )[0]
    if (!cen) return e.json(200, { ok: false, erro: 'sem central' })
    out.central = {
      id: cen.id,
      tem_sessao: String(cen.get('session_id') || '') !== '',
      modelo_aviso_vendedor: String(cen.get('modelo_aviso_vendedor') || ''),
      segredo: String(cen.get('nome_segredo_chave') || ''),
      empresa: String(cen.get('empresa') || ''),
    }
    var chave = ''
    try {
      const n = String(cen.get('nome_segredo_chave') || '')
      if (n !== '') chave = String($secrets.get(n) || '')
      if (chave === '') chave = String($secrets.get('DAPI_USER_KEY') || '')
    } catch (eK) {}
    const sess = String(cen.get('session_id') || '')
    const urls = [
      'https://api.d-api.cloud/api/v1/connections/cloud-api/' +
        encodeURIComponent(sess) +
        '/templates',
      'https://api.d-api.cloud/api/v1/connections/cloud-api/' +
        encodeURIComponent(sess) +
        '/templates?status=ALL&limit=200',
    ]
    out.modelos = []
    for (const u of urls) {
      try {
        const r = $http.send({
          url: u,
          method: 'GET',
          headers: { Authorization: chave, Accept: 'application/json' },
          timeout: 25,
        })
        var b = r.body
        if (Array.isArray(b)) b = String.fromCharCode.apply(null, b)
        b = String(b || '')
        var lista = []
        try {
          const j = JSON.parse(b)
          lista = j.data || j.templates || j
          if (!Array.isArray(lista)) lista = []
        } catch (eP) {}
        const itens = []
        for (const t of lista) {
          var corpo = ''
          try {
            for (const c of t.components || []) {
              if (String(c.type || '').toUpperCase() === 'BODY') corpo = String(c.text || '')
            }
          } catch (eC) {}
          if (corpo === '') corpo = String(t.bodyText || t.body || '')
          itens.push({
            nome: String(t.name || ''),
            status: String(t.status || ''),
            categoria: String(t.category || ''),
            idioma: String(t.language || ''),
            variaveis: (corpo.match(/\{\{\d+\}\}/g) || []).length,
            corpo: corpo.slice(0, 600),
            motivo: String(t.rejected_reason || ''),
          })
        }
        out.modelos.push({
          http: r.statusCode,
          total: itens.length,
          itens: itens,
          cru: itens.length === 0 ? b.replace(/[0-9]{10,}/g, '***').slice(0, 400) : '',
        })
      } catch (eH) {
        out.modelos.push({ erro: String(eH).slice(0, 200) })
      }
    }
  } catch (eTop) {
    out.erro_central = String(eTop).slice(0, 200)
  }

  // ---------- avisos ao vendedor (últimas 72h) ----------
  try {
    const desde = new Date(Date.now() - 72 * 3600000).toISOString().replace('T', ' ').slice(0, 19)
    const envs = $app.findRecordsByFilter(
      'whatsapp_envios',
      "motivo='aviso_vendedor' && fixture=false && created>='" + desde + "'",
      '-created',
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

  // ---------- respostas dos vendedores chegam? (últimos 3 dias) ----------
  try {
    const desde3 = new Date(Date.now() - 72 * 3600000).toISOString().replace('T', ' ').slice(0, 19)
    const cxs = $app.findRecordsByFilter(
      'whatsapp_conexoes',
      "papel='vendedor' && ativo=true && fixture=false",
      '',
      50,
      0,
    )
    out.vendedores = []
    var iV = 0
    for (const c of cxs) {
      iV++
      const linha = {
        n: iV,
        tem_sessao: String(c.get('session_id') || '') !== '',
        segredo: String(c.get('nome_segredo_chave') || ''),
        tem_usuario: String(c.get('vendedor_user') || '') !== '',
      }
      try {
        const ms = $app.findRecordsByFilter(
          'whatsapp_mensagens',
          "conexao='" + c.id + "' && created>='" + desde3 + "'",
          '',
          3000,
          0,
        )
        const cont = {}
        for (const m of ms) {
          const k = String(m.get('direcao') || '') + '/' + String(m.get('autor') || '')
          cont[k] = (cont[k] || 0) + 1
        }
        linha.mensagens_3d = cont
      } catch (eM) {}
      try {
        const cvs = $app.findRecordsByFilter(
          'whatsapp_conversas',
          "conexao='" + c.id + "' && fixture=false",
          '',
          3000,
          0,
        )
        const ua = {}
        for (const cv of cvs) {
          const k = String(cv.get('ultimo_autor') || '')
          ua[k] = (ua[k] || 0) + 1
        }
        linha.conversas_ultimo_autor = ua
      } catch (eCv) {}
      out.vendedores.push(linha)
    }
  } catch (eV) {
    out.vendedores_erro = String(eV).slice(0, 200)
  }

  // ---------- eventos do webhook nas últimas 24h ----------
  try {
    const desde1 = new Date(Date.now() - 24 * 3600000).toISOString().replace('T', ' ').slice(0, 19)
    const evs = $app.findRecordsByFilter(
      'whatsapp_eventos',
      "created>='" + desde1 + "'",
      '',
      5000,
      0,
    )
    const pe = {}
    for (const v of evs) {
      const k = String(v.get('evento') || '') + '/' + String(v.get('resultado') || '')
      pe[k] = (pe[k] || 0) + 1
    }
    out.eventos_24h = pe
  } catch (eE) {}
  return e.json(200, out)
})
