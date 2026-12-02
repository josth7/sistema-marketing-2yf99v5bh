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
  // ---------- pedir à Meta o modelo do aviso ao vendedor (autorizado pelo Rodrigo, 02/12) ----------
  const criar = String(e.request.url.query().get('criar') || '')
  // ---------- ver o motivo da recusa de um modelo ----------
  const verId = String(e.request.url.query().get('ver') || '').replace(/\D/g, '')
  if (verId !== '') {
    const resV = {}
    try {
      const cenV = $app.findRecordsByFilter(
        'whatsapp_conexoes',
        "papel='central' && ativo=true && fixture=false",
        '',
        1,
        0,
      )[0]
      var chV = ''
      try {
        chV = String($secrets.get(String(cenV.get('nome_segredo_chave') || '')) || '')
      } catch (eKv) {}
      const baseV =
        'https://api.d-api.cloud/api/v1/connections/cloud-api/' +
        encodeURIComponent(String(cenV.get('session_id') || '')) +
        '/templates'
      for (const u of [
        baseV + '/' + verId,
        baseV + '?status=REJECTED',
        baseV + '?name=aviso_vendedor_novo_cliente',
      ]) {
        try {
          const rV = $http.send({
            url: u,
            method: 'GET',
            headers: { Authorization: chV, Accept: 'application/json' },
            timeout: 25,
          })
          var bV = rV.body
          if (Array.isArray(bV)) bV = String.fromCharCode.apply(null, bV)
          resV[u.replace(/.*\/templates/, '')] =
            rV.statusCode +
            ' ' +
            String(bV || '')
              .replace(/[0-9]{10,}/g, '***')
              .slice(0, 1500)
        } catch (eV) {
          resV[u] = 'erro ' + String(eV).slice(0, 120)
        }
      }
    } catch (eVt) {
      resV.erro = String(eVt).slice(0, 200)
    }
    return e.json(200, resV)
  }
  // 02/12: versão curta, sem link e sem assunto (3 variáveis)
  if (criar === 'aviso_vendedor_cliente') {
    try {
      const cen3 = $app.findRecordsByFilter(
        'whatsapp_conexoes',
        "papel='central' && ativo=true && fixture=false",
        '',
        1,
        0,
      )[0]
      var ch3 = ''
      try {
        ch3 = String($secrets.get(String(cen3.get('nome_segredo_chave') || '')) || '')
      } catch (eK3) {}
      const corpo3 = {
        name: criar,
        category: String(e.request.url.query().get('cat') || 'UTILITY'),
        language: 'pt_BR',
        bodyText:
          'Olá, {{1}}! Você tem um novo cliente para atender: {{2}}, telefone {{3}}. ' +
          'Os detalhes da conversa estão no sistema de atendimento da Haisan.',
        bodyExamples: ['Fábio', 'Maria Souza', '(41) 99999-0000'],
      }
      const r3 = $http.send({
        url:
          'https://api.d-api.cloud/api/v1/connections/cloud-api/' +
          encodeURIComponent(String(cen3.get('session_id') || '')) +
          '/templates',
        method: 'POST',
        headers: {
          Authorization: ch3,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(corpo3),
        timeout: 30,
      })
      var b3 = r3.body
      if (Array.isArray(b3)) b3 = String.fromCharCode.apply(null, b3)
      return e.json(200, {
        criar: criar,
        http: r3.statusCode,
        resp: String(b3 || '').slice(0, 800),
      })
    } catch (eC3) {
      return e.json(200, { criar: criar, erro: String(eC3).slice(0, 300) })
    }
  }
  if (criar === 'aviso_atendimento_vendedor' || criar === 'aviso_vendedor_novo_cliente') {
    try {
      const cenC = $app.findRecordsByFilter(
        'whatsapp_conexoes',
        "papel='central' && ativo=true && fixture=false",
        '',
        1,
        0,
      )[0]
      var chC = ''
      try {
        chC = String($secrets.get(String(cenC.get('nome_segredo_chave') || '')) || '')
      } catch (eKc) {}
      const corpoM = {
        name: criar,
        // 02/12: UTILITY foi recusado na hora; o Rodrigo topou pagar marketing
        category: criar === 'aviso_vendedor_novo_cliente' ? 'MARKETING' : 'UTILITY',
        language: 'pt_BR',
        bodyText:
          'Olá, {{1}}! Um novo atendimento foi passado para você.\n\n' +
          'Cliente: {{2}}\nTelefone: {{3}}\nAssunto: {{4}}\n\n' +
          'Para chamar o cliente agora: {{5}}\n\n' +
          'Aviso automático do atendimento Haisan.',
        bodyExamples: [
          'Fábio',
          'Maria Souza',
          '(41) 99999-0000',
          'quer orçamento de cadeiras para escritório',
          'https://wa.me/5541999990000',
        ],
      }
      const rC = $http.send({
        url:
          'https://api.d-api.cloud/api/v1/connections/cloud-api/' +
          encodeURIComponent(String(cenC.get('session_id') || '')) +
          '/templates',
        method: 'POST',
        headers: {
          Authorization: chC,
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
  // ---------- etiquetas: catálogo, marcações e permissão de cada vendedor ----------
  try {
    out.etiquetas = {
      catalogo: $app.findRecordsByFilter('whatsapp_etiquetas', 'fixture=false', '', 500, 0).length,
      ativas: $app.findRecordsByFilter(
        'whatsapp_etiquetas',
        'fixture=false && ativa=true',
        '',
        500,
        0,
      ).length,
      marcacoes: $app.findRecordsByFilter(
        'whatsapp_conversa_etiquetas',
        'fixture=false',
        '',
        20000,
        0,
      ).length,
    }
    const lerL = (raw) => {
      try {
        if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number')
          return JSON.parse(String.fromCharCode.apply(null, raw))
        if (typeof raw === 'string') return JSON.parse(raw)
        return raw || []
      } catch (x) {
        return []
      }
    }
    const cxs = $app.findRecordsByFilter(
      'whatsapp_conexoes',
      "papel='vendedor' && ativo=true && fixture=false",
      '',
      50,
      0,
    )
    out.permissoes_vendedores = []
    var iP = 0
    for (const c of cxs) {
      iP++
      const u = String(c.get('vendedor_user') || '')
      const gs = $app.findRecordsByFilter(
        'access_grants',
        "user_id='" + u + "' && revoked_at=''",
        '',
        60,
        0,
      )
      const acoes = []
      const emps = []
      const papeis = []
      var validade = ''
      for (const g of gs) {
        for (const a of lerL(g.get('actions'))) if (acoes.indexOf(a) < 0) acoes.push(a)
        const em = String(g.get('empresa') || '')
        if (emps.indexOf(em) < 0) emps.push(em)
        papeis.push(String(g.get('role') || ''))
        validade +=
          String(g.get('valid_from') || '').slice(0, 10) +
          '>' +
          String(g.get('valid_until') || '').slice(0, 10) +
          ' '
      }
      out.permissoes_vendedores.push({
        n: iP,
        grants: gs.length,
        acoes: acoes,
        empresas: emps,
        papeis: papeis,
        validade: validade,
      })
    }
  } catch (eEt) {
    out.etiquetas_erro = String(eEt).slice(0, 200)
  }

  // ---------- "sem resposta" preso: linha com conversa antiga do cliente e resposta nossa mais nova em outro número ----------
  try {
    const cvs = $app.findRecordsByFilter('whatsapp_conversas', 'fixture=false', '', 8000, 0)
    const porTel = {}
    for (const cv of cvs) {
      var d = String(cv.get('contato_telefone') || '').replace(/\D/g, '')
      if (d.indexOf('55') === 0 && d.length > 11) d = d.slice(2)
      if (d.length === 11 && d.charAt(2) === '9') d = d.slice(0, 2) + d.slice(3)
      if (d === '') continue
      if (!porTel[d]) porTel[d] = []
      porTel[d].push(cv)
    }
    var linhasEsperando = 0
    var presas = 0
    var resolvidasIgnoradas = 0
    for (const k in porTel) {
      var uCli = 0
      var uNossa = 0
      var resolv = 0
      var algumaCliente = false
      for (const cv of porTel[k]) {
        const q = new Date(String(cv.get('ultima_mensagem_em') || '').replace(' ', 'T')).getTime()
        if (String(cv.get('ultimo_autor') || '') === 'cliente') {
          algumaCliente = true
          if (q > uCli) uCli = q
        } else if (q > uNossa) uNossa = q
        const rq = new Date(String(cv.get('resolvida_em') || '').replace(' ', 'T')).getTime()
        if (rq > resolv) resolv = rq
      }
      if (!algumaCliente) continue
      linhasEsperando++
      if (uNossa > uCli) presas++
      else if (resolv > uCli) resolvidasIgnoradas++
    }
    out.sem_resposta = {
      linhas_marcadas_hoje: linhasEsperando,
      ja_respondidas_em_outro_numero: presas,
      resolvidas_mas_marcadas: resolvidasIgnoradas,
    }
  } catch (eSr) {
    out.sem_resposta_erro = String(eSr).slice(0, 200)
  }
  // ---------- teste: o mesmo caminho da criação de etiqueta (registro de teste, apagado em seguida) ----------
  try {
    const passos = []
    try {
      const js = $app.findRecordsByFilter(
        'whatsapp_etiquetas',
        "empresa='466e6h3zvebl0rf' && fixture=true && nome_chave={:chave}",
        '',
        1,
        0,
        { chave: 'teste diag' },
      )
      passos.push('busca ok ' + js.length)
    } catch (b1) {
      passos.push('busca ERRO ' + String(b1).slice(0, 160))
    }
    try {
      const r = new Record($app.findCollectionByNameOrId('whatsapp_etiquetas'))
      r.set('empresa', '466e6h3zvebl0rf')
      r.set('nome_chave', 'teste diag')
      r.set('fixture', true)
      r.set('criado_por', 'diag')
      r.set('nome', 'Teste diag')
      r.set('cor', 'cinza')
      r.set('ativa', true)
      $app.save(r)
      passos.push('salvar ok')
      const l = new Record($app.findCollectionByNameOrId('whatsapp_conversa_etiquetas'))
      l.set('empresa', '466e6h3zvebl0rf')
      l.set('conversa', 'diagconversa000')
      l.set('etiqueta', r.id)
      l.set('por', 'diag')
      l.set('fixture', true)
      $app.save(l)
      passos.push('marcar ok')
      $app.delete(l)
      $app.delete(r)
      passos.push('apagado')
    } catch (b2) {
      passos.push('ERRO ' + String(b2).slice(0, 200))
    }
    out.teste_etiqueta = passos
  } catch (eTe) {}
  return e.json(200, out)
})
