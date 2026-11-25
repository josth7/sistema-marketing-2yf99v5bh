/// <reference path="../pb_data/types.d.ts" />
/**
 * POR QUE O ENVIO VALIDADO PELO CONSULTOR NÃO RODA (25/11)
 *
 * O caminho é `whatsapp_transferencias.js`. O código só enfileira o aviso ao
 * vendedor quando DUAS condições passam:
 *
 *     apresentacaoLigada  = conexao.apresentacao_ativa === true
 *     modeloApresentacao  = conexao.modelo_apresentacao_vendedor !== ''
 *
 * Se qualquer uma falhar, ele NÃO envia e grava no lead:
 *   "Aviso ao vendedor NÃO enviado: apresentação desligada (CA-3-68)"
 *
 * Aqui se lê o estado real de cada conexão e as decisões de gestão.
 *
 * GET /backend/v1/check/porque-whatsapp
 */
routerAdd(
  'GET',
  '/backend/v1/check/porque-whatsapp',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    const app = $app
    const out = { ok: true, conexoes: [], nao_enviados_hoje: 0, amostra: [] }

    // ---------- 1. o estado de cada conexão ----------
    try {
      for (const c of app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_conexoes'),
        'ativo=true && fixture=false',
        '',
        30,
        0,
      )) {
        out.conexoes.push({
          nome: String(c.get('nome_exibicao') || '').slice(0, 22),
          papel: String(c.get('papel') || ''),
          apresentacao_ativa: c.get('apresentacao_ativa') === true,
          modelo_apresentacao_vendedor: String(c.get('modelo_apresentacao_vendedor') || '').slice(
            0,
            40,
          ),
          modelo_aviso_vendedor: String(c.get('modelo_aviso_vendedor') || '').slice(0, 40),
        })
      }
    } catch (e0) {
      out.erro = String(e0).slice(0, 140)
    }

    // ---------- 2. os "NÃO enviado" registrados nos leads ----------
    var evs = []
    try {
      evs = app.findRecordsByFilter(
        app.findCollectionByNameOrId('crm_lead_events'),
        "tipo='nota' && texto~'apresentação desligada'",
        '-created',
        200,
        0,
      )
    } catch (e1) {}
    out.nao_enviados_total = evs.length
    const hoje = new Date().toISOString().slice(0, 10)
    for (const v of evs) {
      if (String(v.get('created') || '').slice(0, 10) === hoje) out.nao_enviados_hoje++
      if (out.amostra.length < 5) {
        out.amostra.push({
          em: String(v.get('created') || '').slice(0, 16),
          texto: String(v.get('texto') || '').slice(0, 90),
        })
      }
    }

    // ---------- 3. a decisão de gestão (CA-3-68) ----------
    var cfg = null
    try {
      for (const v of app.findRecordsByFilter('admin_config', '', '', 200, 0)) {
        if (!cfg || Number(v.get('versao') || 0) > Number(cfg.get('versao') || 0)) cfg = v
      }
    } catch (e2) {}
    if (cfg) {
      out.gestao = {
        versao: Number(cfg.get('versao') || 0),
        // campos que podem autorizar o gasto com template
        apresentacao_paga: cfg.get('apresentacao_paga') === true,
        campos: [],
      }
      try {
        const det = app.findCollectionByNameOrId('admin_config')
        for (const f of det.fields || []) out.gestao.campos.push(String(f.name))
      } catch (e3) {}
    }

    // ---------- 4. veredito ----------
    var ligadas = 0
    var comModelo = 0
    for (const c of out.conexoes) {
      if (c.papel !== 'vendedor') continue
      if (c.apresentacao_ativa) ligadas++
      if (c.modelo_apresentacao_vendedor !== '') comModelo++
    }
    out.veredito = {
      vendedores: out.conexoes.filter(function (c) {
        return c.papel === 'vendedor'
      }).length,
      com_apresentacao_ligada: ligadas,
      com_modelo_configurado: comModelo,
    }

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
