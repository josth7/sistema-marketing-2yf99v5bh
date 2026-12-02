/// <reference path="../pb_data/types.d.ts" />
/**
 * tmp_0212_diag — rotina TEMPORÁRIA de 02/12/2026 (consultor).
 * Aviso ao vendedor sem precisar do "oi": cria UMA vez o modelo de utilidade
 * `haisan_aviso_vendedor` na conta da central (pela D-API), acompanha a
 * aprovação da Meta e, quando aprovado, grava o nome em
 * whatsapp_conexoes.modelo_aviso_vendedor da central. Variáveis na ordem que o
 * sistema já usa: {{1}} vendedor, {{2}} cliente, {{3}} telefone,
 * {{4}} contexto, {{5}} link. Depois de ligado vira stub.
 */
cronAdd('tmp_0212_diag', '* * * * *', () => {
  const L = (s) => console.log('MODELO0212 ' + s)
  const NOME = 'haisan_aviso_vendedor'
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
      if (chave === '') chave = String($secrets.get('DAPI_USER_KEY') || '')
    } catch (eK) {}
    const base =
      'https://api.d-api.cloud/api/v1/connections/cloud-api/' +
      encodeURIComponent(sess) +
      '/templates'
    const ler = (r) => {
      var b = r.body
      if (Array.isArray(b)) b = String.fromCharCode.apply(null, b)
      return String(b || '')
    }

    // 1) já existe?
    const r1 = $http.send({
      url: base,
      method: 'GET',
      headers: { Authorization: chave, Accept: 'application/json' },
      timeout: 25,
    })
    var lista = []
    try {
      const j = JSON.parse(ler(r1))
      lista = j.data || j.templates || j
      if (!Array.isArray(lista)) lista = []
    } catch (eP) {}
    var meu = null
    for (const t of lista) if (String(t.name) === NOME) meu = t

    // 02/12 13:55: a Meta já tem o modelo (criado numa tentativa anterior) e a
    // lista da D-API não mostra modelo pendente. Não tenta criar de novo:
    // só acompanha, a cada 10 min, e liga a central quando aparecer aprovado.
    if (!meu) {
      if (new Date().getMinutes() % 10 === 0)
        L('modelo ' + NOME + ' ainda não aparece na lista (aguardando a Meta)')
      return
    }
    if (false) {
      // formato da D-API (não o da Meta): o corpo vai em `bodyText`
      const corpo = {
        name: NOME,
        category: 'UTILITY',
        language: 'pt_BR',
        bodyText:
          'Olá, {{1}}! Um cliente está esperando o seu atendimento.\n\n' +
          'Cliente: {{2}}\nTelefone: {{3}}\nContexto: {{4}}\n\n' +
          'Para responder agora, toque no link: {{5}}\n\n' +
          'Este é um aviso automático do sistema de atendimento.',
        bodyExamples: [
          'Fábio',
          'Maria Souza',
          '(41) 99999-0000',
          'respondeu na central: "Quero saber o preço"',
          'https://wa.me/5541999990000',
        ],
      }
      const r2 = $http.send({
        url: base,
        method: 'POST',
        headers: {
          Authorization: chave,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(corpo),
        timeout: 25,
      })
      return L('criar http=' + r2.statusCode + ' resp=' + ler(r2).slice(0, 300))
    }

    const st = String(meu.status || '').toUpperCase()
    L(
      'modelo ' +
        NOME +
        ' status=' +
        st +
        ' categoria=' +
        meu.category +
        ' motivo=' +
        String(meu.rejected_reason || ''),
    )
    if (st === 'APPROVED' && String(cen.get('modelo_aviso_vendedor') || '') === '') {
      cen.set('modelo_aviso_vendedor', NOME)
      $app.save(cen)
      L('central ligada com o modelo ' + NOME)
    }
  } catch (e) {
    L('ERRO ' + String(e).slice(0, 200))
  }
})
