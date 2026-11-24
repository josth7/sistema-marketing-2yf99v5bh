/// <reference path="../pb_data/types.d.ts" />
/**
 * POST /backend/v1/concorrentes/pareceres — o Maestro grava o parecer comparativo
 * de concorrentes (SPEC-4-004). Rota ASSINADA, mesmo padrão de POST /backend/v1/analises:
 *   X-Maestro-Timestamp: segundos (janela de 300 s)
 *   X-Maestro-Signature: hs256(ts + '.POST./backend/v1/concorrentes/pareceres.' + corpo_canonico,
 *                              MAESTRO_SHARED_SECRET)
 *   corpo_canonico = JSON com as chaves ordenadas, sem espaços (igual ao /analises).
 * Corpo (contrato concorrentes/v1):
 *   { evento_id, periodo_inicio?, periodo_fim?, modelo?,
 *     secoes: { posicionamento|oferta|criativos|preco|testar: { texto, fontes: [ref] } },
 *     fontes: [ { tipo, ref, acessado_em: 'AAAA-MM-DD', acessivel: bool } ] }
 *   tipo: site | instagram | facebook | biblioteca_anuncios | observacao | cadastro | outro
 *   (site/instagram/facebook/biblioteca_anuncios só com https://). Cada seção cita ao menos
 *   uma fonte da lista. Fonte que não abriu: acessivel=false (a tela mostra "não acessível em dd/mm").
 * Respostas: 401 assinatura/timestamp; 404 evento; 422 sem fontes, seção vazia ou fonte
 * inválida; 200 replay (mesmo evento_id devolve o parecer existente); 201 criado.
 * O parecer nasce `rascunho` com o rótulo "Gerado por IA — validar antes de decidir" e o
 * evento passa a `concluido`. A IA nunca altera campanha: esta rota só grava o parecer.
 */
routerAdd('POST', '/backend/v1/concorrentes/pareceres', (e) => {
  const app = $app
  let canal = null
  try {
    const rc = app.findRecordsByFilter('canal_estado', '', '', 1, 0)
    if (rc && rc.length > 0) canal = rc[0]
  } catch (eC) {}
  let seg = ''
  try {
    const v = $secrets.get('MAESTRO_SHARED_SECRET')
    if (v) seg = String(v)
  } catch (eS) {}
  if (!seg && canal) seg = String(canal.get('segredo_teste') || '')
  if (!seg) {
    return e.json(503, {
      ok: false,
      erro: 'canal_indisponivel',
      detalhe: 'segredo não configurado',
    })
  }
  const tsHeader = String(e.request.header.get('X-Maestro-Timestamp') || '')
  const sigHeader = String(e.request.header.get('X-Maestro-Signature') || '')
  const agora = Math.floor(Date.now() / 1000)
  const ts = Number(tsHeader)
  if (!tsHeader || !Number.isFinite(ts) || Math.abs(agora - ts) > 300) {
    return e.json(401, { ok: false, erro: 'timestamp ausente ou fora da janela de 300s' })
  }
  const caminho = String(e.request.requestURI || '').split('?')[0]
  const corpoBruto = (function () {
    try {
      const b = e.requestInfo().body
      if (!b) return ''
      return (function canon(o) {
        if (o === null) return 'null'
        if (Array.isArray(o)) {
          const partes = []
          for (const v of o) partes.push(canon(v))
          return '[' + partes.join(',') + ']'
        }
        if (typeof o === 'object') {
          const chaves = []
          for (const k in o) {
            if (Object.prototype.hasOwnProperty.call(o, k)) chaves.push(k)
          }
          chaves.sort()
          const partes = []
          for (const k of chaves) partes.push(JSON.stringify(k) + ':' + canon(o[k]))
          return '{' + partes.join(',') + '}'
        }
        return JSON.stringify(o)
      })(b)
    } catch (eJ) {
      return ''
    }
  })()
  const esperada = $security.hs256(tsHeader + '.POST.' + caminho + '.' + corpoBruto, seg)
  let igual = false
  try {
    igual = $security.equal(esperada, sigHeader)
  } catch (eEq) {
    if (esperada.length === sigHeader.length) {
      let diff = 0
      for (let i = 0; i < esperada.length; i++)
        diff |= esperada.charCodeAt(i) ^ sigHeader.charCodeAt(i)
      igual = diff === 0
    }
  }
  if (!igual) return e.json(401, { ok: false, erro: 'assinatura inválida' })
  if (canal) {
    try {
      canal.set('ultimo_consumo_em', new Date().toISOString())
      canal.set('ciclos_sem_consumo', 0)
      canal.set('atualizado_em', new Date().toISOString())
      app.save(canal)
    } catch (eCs) {}
  }

  const b = e.requestInfo().body || {}
  const eventoId = String(b.evento_id || '').trim()
  if (eventoId === '') {
    return e.json(422, {
      ok: false,
      erro: 'entrada inválida',
      campos: { evento_id: 'obrigatório' },
    })
  }
  let ev = null
  try {
    ev = app.findRecordById('analysis_events', eventoId)
  } catch (_) {}
  if (!ev) return e.json(404, { ok: false, erro: 'evento não encontrado' })
  if (String(ev.get('tipo') || '') !== 'concorrentes') {
    return e.json(422, {
      ok: false,
      erro: 'evento não é de concorrentes',
      campos: { evento_id: 'tipo diferente de concorrentes' },
    })
  }
  // idempotência: mesmo evento → devolve o parecer existente sem duplicar
  const jaTem = app.findRecordsByFilter(
    'concorrentes_pareceres',
    "evento_id='" + ev.id + "'",
    '',
    1,
    0,
  )
  if (jaTem.length > 0) {
    return e.json(200, { ok: true, replay: true, id: jaTem[0].id, status: jaTem[0].get('status') })
  }

  // ---------- validação: frase sem fonte não entra ----------
  const SECOES = ['posicionamento', 'oferta', 'criativos', 'preco', 'testar']
  const TIPOS = [
    'site',
    'instagram',
    'facebook',
    'biblioteca_anuncios',
    'observacao',
    'cadastro',
    'outro',
  ]
  const PAGINAS = ['site', 'instagram', 'facebook', 'biblioteca_anuncios']
  const erros = {}
  const fontesOk = []
  const refs = {}
  if (!Array.isArray(b.fontes) || b.fontes.length === 0) {
    erros.fontes = 'obrigatório: ao menos uma fonte'
  } else if (b.fontes.length > 80) {
    erros.fontes = 'máx. 80 fontes'
  } else {
    for (let i = 0; i < b.fontes.length; i++) {
      const f = b.fontes[i] || {}
      const tipo = String(f.tipo || '')
      const ref = String(f.ref || '').trim()
      const quando = String(f.acessado_em || '')
      if (TIPOS.indexOf(tipo) < 0) erros['fontes.' + i + '.tipo'] = 'use ' + TIPOS.join(', ')
      if (ref === '' || ref.length > 500) erros['fontes.' + i + '.ref'] = 'obrigatório (máx. 500)'
      else if (PAGINAS.indexOf(tipo) >= 0 && !/^https:\/\/\S+$/.test(ref))
        erros['fontes.' + i + '.ref'] = 'página só com https://'
      if (!/^\d{4}-\d{2}-\d{2}/.test(quando))
        erros['fontes.' + i + '.acessado_em'] = 'data AAAA-MM-DD'
      if (typeof f.acessivel !== 'boolean') erros['fontes.' + i + '.acessivel'] = 'true ou false'
      fontesOk.push({
        tipo: tipo,
        ref: ref,
        acessado_em: quando.slice(0, 10),
        acessivel: f.acessivel === true,
      })
      refs[ref] = true
    }
  }
  const secoesOk = {}
  const sec = b.secoes && typeof b.secoes === 'object' ? b.secoes : null
  if (!sec) erros.secoes = 'obrigatório: ' + SECOES.join(', ')
  else {
    for (const k of SECOES) {
      const s = sec[k]
      const texto = String((s && typeof s === 'object' ? s.texto : s) || '').trim()
      const fs = s && typeof s === 'object' && Array.isArray(s.fontes) ? s.fontes : []
      if (texto === '') {
        erros['secoes.' + k] = 'seção vazia'
        continue
      }
      if (texto.length > 4000) {
        erros['secoes.' + k] = 'máx. 4000 caracteres'
        continue
      }
      if (fs.length === 0) {
        erros['secoes.' + k] = 'cite ao menos uma fonte'
        continue
      }
      const citadas = []
      for (const r of fs) {
        const rr = String(r || '').trim()
        if (!refs[rr])
          erros['secoes.' + k] = 'fonte citada fora da lista de fontes: ' + rr.slice(0, 80)
        citadas.push(rr)
      }
      secoesOk[k] = { texto: texto, fontes: citadas }
    }
  }
  const pIni = String(ev.get('period_start') || '')
  const pFim = String(ev.get('period_end') || '')
  if (b.periodo_inicio !== undefined && String(b.periodo_inicio) !== pIni)
    erros.periodo_inicio = 'diferente do período do evento (' + pIni + ')'
  if (b.periodo_fim !== undefined && String(b.periodo_fim) !== pFim)
    erros.periodo_fim = 'diferente do período do evento (' + pFim + ')'
  if (Object.keys(erros).length > 0) {
    return e.json(422, { ok: false, erro: 'parecer recusado', campos: erros })
  }

  const agoraISO = new Date().toISOString()
  const rec = new Record(app.findCollectionByNameOrId('concorrentes_pareceres'))
  rec.set('empresa', String(ev.get('empresa') || ''))
  rec.set('evento_id', ev.id)
  rec.set('periodo_inicio', pIni)
  rec.set('periodo_fim', pFim)
  rec.set('secoes', JSON.stringify(secoesOk))
  rec.set('fontes', JSON.stringify(fontesOk))
  rec.set('modelo', String(b.modelo || '').slice(0, 120))
  rec.set('status', 'rascunho')
  rec.set('rotulo', 'Gerado por IA — validar antes de decidir')
  rec.set('gerado_em', agoraISO)
  rec.set('fixture', ev.get('fixture') === true)
  try {
    app.save(rec)
  } catch (eSave) {
    const outra = app.findRecordsByFilter(
      'concorrentes_pareceres',
      "evento_id='" + ev.id + "'",
      '',
      1,
      0,
    )
    if (outra.length > 0) {
      return e.json(200, {
        ok: true,
        replay: true,
        id: outra[0].id,
        status: outra[0].get('status'),
      })
    }
    return e.json(500, { ok: false, erro: 'falha_gravacao', detalhe: String(eSave).slice(0, 160) })
  }
  try {
    ev.set('estado', 'concluido')
    ev.set('concluded_at', agoraISO)
    app.save(ev)
  } catch (eEv) {}
  // SPEC-4-008: execução do parecer (só se a quinzena tem linha — o "gerar agora" não tem)
  try {
    const exP = app.findRecordsByFilter('rotina_execucoes', "chave='evt:" + ev.id + "'", '', 1, 0)
    if (exP.length > 0) {
      if (String(exP[0].get('iniciou_em') || '') === '') exP[0].set('iniciou_em', agoraISO)
      exP[0].set('terminou_em', agoraISO)
      exP[0].set('resultado', 'ok')
      exP[0].set('motivo', '')
      exP[0].set('analise_id', rec.id)
      app.save(exP[0])
    }
  } catch (eP) {}
  return e.json(201, { ok: true, replay: false, id: rec.id, status: 'rascunho' })
})
