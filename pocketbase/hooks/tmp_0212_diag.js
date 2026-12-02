/// <reference path="../pb_data/types.d.ts" />
/**
 * LIGA O MODELO DO AVISO AO VENDEDOR NA CENTRAL (consultor, 02/12/2026).
 *
 * Pedido do Rodrigo (02/12): a central manda ao vendedor os leads e a lista de
 * esperando SEM depender do "oi" (janela de 24h). Para isso a central usa um
 * modelo aprovado pela Meta, com 5 variáveis na ordem que o sistema já monta:
 *   {{1}} vendedor, {{2}} cliente, {{3}} telefone, {{4}} assunto, {{5}} link.
 *
 * A cada 10 min este cron lê os modelos da conta da central (D-API). Quando um
 * dos nomes abaixo aparece APROVADO com 5 variáveis, grava o nome em
 * whatsapp_conexoes.modelo_aviso_vendedor da central. A partir daí:
 *   - todo aviso novo (lead novo, esperando, 2º alerta, cliente respondeu na
 *     central) sai pelo modelo, com ou sem janela;
 *   - os avisos guardados das últimas 48h saem pelo modelo (wa_avisos_retidos),
 *     no máximo 5 por vendedor por rodada.
 * Se o modelo deixar de estar aprovado (pausado/recusado), a central volta ao
 * texto com janela — o aviso nunca é perdido, fica guardado.
 */
cronAdd('tmp_0212_diag', '*/10 * * * *', () => {
  const L = (s) => console.log('MODELO_AVISO ' + s)
  const NOMES = [
    'aviso_vendedor_curto',
    'aviso_vendedor_curto_mkt',
    'aviso_vendedor_lead',
    'aviso_vendedor_lead_mkt',
    'aviso_vendedor_novo_cliente',
    'aviso_atendimento_vendedor',
    'haisan_aviso_vendedor',
  ]
  try {
    const cen = $app.findRecordsByFilter(
      'whatsapp_conexoes',
      "papel='central' && ativo=true && fixture=false",
      '',
      1,
      0,
    )[0]
    if (!cen) return L('sem central')
    const sess = String(cen.get('session_id') || '')
    var chave = ''
    try {
      const n = String(cen.get('nome_segredo_chave') || '')
      if (n !== '') chave = String($secrets.get(n) || '')
    } catch (eK) {}
    if (chave === '' || sess === '') return L('central sem chave ou sessão')
    const r1 = $http.send({
      url:
        'https://api.d-api.cloud/api/v1/connections/cloud-api/' +
        encodeURIComponent(sess) +
        '/templates',
      method: 'GET',
      headers: { Authorization: chave, Accept: 'application/json' },
      timeout: 25,
    })
    var b = r1.body
    if (Array.isArray(b)) b = String.fromCharCode.apply(null, b)
    var lista = []
    try {
      const j = JSON.parse(String(b || ''))
      lista = j.data || j.templates || j
      if (!Array.isArray(lista)) lista = []
    } catch (eP) {}
    var aprovado = ''
    for (const nome of NOMES) {
      for (const t of lista) {
        if (String(t.name) !== nome) continue
        if (String(t.status || '').toUpperCase() !== 'APPROVED') continue
        // formato da lista da D-API: `body` (texto) e `bodyParamCount`
        var corpo = String(t.body || '')
        try {
          for (const c of t.components || []) {
            if (String(c.type || '').toUpperCase() === 'BODY') corpo = String(c.text || '')
          }
        } catch (eC) {}
        const nVars =
          t.bodyParamCount !== undefined && t.bodyParamCount !== null
            ? Number(t.bodyParamCount)
            : (corpo.match(/\{\{\d+\}\}/g) || []).length
        // modelo completo (5) ou curto sem link (4) — a fila corta o excesso
        if (nVars !== 5 && !(nVars === 4 && nome.indexOf('aviso_vendedor_curto') === 0)) continue
        if (aprovado === '') aprovado = nome
      }
    }
    const atual = String(cen.get('modelo_aviso_vendedor') || '')
    if (aprovado !== '' && atual !== aprovado) {
      cen.set('modelo_aviso_vendedor', aprovado)
      $app.save(cen)
      L('central ligada com o modelo ' + aprovado)
    } else if (
      aprovado === '' &&
      atual !== '' &&
      Number(r1.statusCode) === 200 &&
      lista.length > 0
    ) {
      // só desliga com a lista lida de verdade (falha da D-API não desliga)
      cen.set('modelo_aviso_vendedor', '')
      $app.save(cen)
      L('modelo ' + atual + ' não está mais aprovado; central voltou ao texto com janela')
    }
  } catch (e) {
    L('ERRO ' + String(e).slice(0, 200))
  }
})
