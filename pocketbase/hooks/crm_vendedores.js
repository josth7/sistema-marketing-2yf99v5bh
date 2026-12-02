/// <reference path="../pb_data/types.d.ts" />
// reimplantado em 02/12 (a implantação anterior caiu no meio)
/**
 * VENDEDORES PARA "TROCAR VENDEDOR" NO CRM (17/11, call com a Anézia).
 *
 * Lista quem pode receber lead: usuário com CONEXÃO de vendedor ATIVA e real
 * (não fixture). É a mesma regra do rodízio — conta de gestão, agência ou
 * marketing nunca aparece.
 *
 * Rota: GET /backend/v1/crm/vendedores → { ok, itens: [{ id, nome, final }] }
 */
routerAdd(
  'GET',
  '/backend/v1/crm/vendedores',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    // ---------- 02/12/2026 (consultor): só vendedores da empresa ativa ----------
    // Antes a lista trazia os vendedores das duas empresas. Mesma regra de
    // empresa ativa das outras rotas (CA-3-88): X-Empresa conferido com os
    // grants; dono (escopo '*') pode pedir qualquer empresa.
    var empresaAtiva = ''
    try {
      var pedidaV = String(e.request.header.get('X-Empresa') || '')
      var empGrantV = []
      var ehDonoV = false
      for (const gV of $app.findRecordsByFilter(
        $app.findCollectionByNameOrId('access_grants'),
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )) {
        var empGV = ''
        try {
          empGV = String(gV.get('empresa') || '')
        } catch (eGV) {}
        if (empGV !== '' && empGrantV.indexOf(empGV) < 0) empGrantV.push(empGV)
        var saV = []
        try {
          var rawV = gV.get('scope_accounts')
          saV =
            Array.isArray(rawV) && rawV.length > 0 && typeof rawV[0] === 'number'
              ? JSON.parse(String.fromCharCode.apply(null, rawV))
              : typeof rawV === 'string'
                ? JSON.parse(rawV)
                : rawV || []
        } catch (eSAV) {}
        if (Array.isArray(saV) && saV.indexOf('*') >= 0) ehDonoV = true
      }
      if (pedidaV !== '') {
        if (!ehDonoV && empGrantV.indexOf(pedidaV) < 0) {
          return e.json(403, { ok: false, erro: 'sem acesso a esta empresa' })
        }
        empresaAtiva = pedidaV
      } else if (empGrantV.length > 0) {
        empresaAtiva = empGrantV[0]
      } else {
        const esV = $app.findRecordsByFilter('empresas', 'ativa=true', '', 1, 0)
        if (esV.length > 0) empresaAtiva = esV[0].id
      }
    } catch (eEmpV) {}
    const filtroEmpresaV =
      empresaAtiva !== '' ? " && empresa='" + String(empresaAtiva).replace(/'/g, '') + "'" : ''

    const itens = []
    try {
      const cxs = $app.findRecordsByFilter(
        'whatsapp_conexoes',
        "papel='vendedor' && ativo=true && fixture=false" + filtroEmpresaV,
        '',
        50,
        0,
      )
      const vistos = {}
      for (const c of cxs) {
        const u = String(c.get('vendedor_user') || '')
        if (u === '' || vistos[u]) continue
        vistos[u] = true
        var nome = ''
        try {
          nome = String($app.findRecordById('users', u).get('name') || '')
        } catch (eU) {}
        if (nome === '')
          nome = String(c.get('nome_exibicao') || c.get('vendedor_nome_publico') || '')
        const d = String(c.get('numero') || '').replace(/\D/g, '')
        itens.push({ id: u, nome: nome, final: d.slice(-4) })
      }
    } catch (e1) {
      return e.json(200, { ok: false, erro: 'não consegui listar os vendedores', itens: [] })
    }
    itens.sort(function (a, b) {
      return a.nome.localeCompare(b.nome)
    })
    return e.json(200, { ok: true, itens: itens })
  },
  $apis.requireAuth(),
)
