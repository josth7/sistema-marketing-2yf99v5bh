/// <reference path="../pb_data/types.d.ts" />
/**
 * PROVA do critério de escopo (19/11).
 *
 * Mostra, para cada pessoa, o que a regra NOVA decide:
 *   · tem conexão de vendedor ativa?  -> vê só o que é dele
 *   · não é vendedor e tem empresa?   -> vê a empresa inteira
 *   · escopo '*'.                     -> vê tudo
 *
 * GET /backend/v1/check/prova-escopo
 */
routerAdd(
  'GET',
  '/backend/v1/check/prova-escopo',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    const app = $app
    const out = { ok: true, vendedores: [], outros: [], resumo: {} }

    // quem tem conexão de vendedor ativa
    const vendedores = {}
    try {
      for (const c of app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_conexoes'),
        "papel='vendedor' && ativo=true",
        '',
        50,
        0,
      )) {
        const uid = String(c.get('vendedor_user') || '')
        if (uid !== '') vendedores[uid] = String(c.get('nome_exibicao') || '')
      }
    } catch (e0) {}

    var usuarios = []
    try {
      usuarios = app.findRecordsByFilter(app.findCollectionByNameOrId('users'), '', '', 200, 0)
    } catch (e1) {}

    for (const u of usuarios) {
      const em = String(u.get('email') || '')
      if (em.indexOf('fixture') >= 0) continue
      if (
        em.indexOf('@haisan.com.br') < 0 &&
        em.indexOf('ecmm') < 0 &&
        em.indexOf('hsgmarketing') < 0
      )
        continue

      var temEmpresa = false
      var temTudo = false
      var acoes = 0
      try {
        for (const g of app.findRecordsByFilter(
          app.findCollectionByNameOrId('access_grants'),
          "user_id='" + u.id + "' && revoked_at=''",
          '',
          10,
          0,
        )) {
          if (String(g.get('empresa') || '') !== '') temEmpresa = true
          var sa = []
          var ra = []
          try {
            const r1 = g.get('scope_accounts')
            sa =
              Array.isArray(r1) && r1.length > 0 && typeof r1[0] === 'number'
                ? JSON.parse(String.fromCharCode.apply(null, r1))
                : typeof r1 === 'string'
                  ? JSON.parse(r1)
                  : r1 || []
          } catch (e2) {}
          try {
            const r2 = g.get('actions')
            ra =
              Array.isArray(r2) && r2.length > 0 && typeof r2[0] === 'number'
                ? JSON.parse(String.fromCharCode.apply(null, r2))
                : typeof r2 === 'string'
                  ? JSON.parse(r2)
                  : r2 || []
          } catch (e3) {}
          if (Array.isArray(sa) && sa.indexOf('*') >= 0) temTudo = true
          if (Array.isArray(ra)) acoes = Math.max(acoes, ra.length)
        }
      } catch (e4) {}

      const ehVendedor = vendedores[u.id] !== undefined
      // a regra publicada:
      var ve
      if (temTudo) ve = 'tudo'
      else if (ehVendedor) ve = 'so o proprio'
      else if (temEmpresa) ve = 'empresa inteira'
      else ve = 'so o proprio'

      const item = {
        email: em,
        acoes: acoes,
        tem_empresa_no_grant: temEmpresa,
        escopo_tudo: temTudo,
        tem_conexao_vendedor: ehVendedor,
        ve: ve,
      }
      if (ehVendedor) out.vendedores.push(item)
      else out.outros.push(item)
    }

    out.resumo = {
      vendedores: out.vendedores.length,
      todos_veem_so_o_proprio: out.vendedores.every(function (v) {
        return v.ve === 'so o proprio'
      }),
    }
    // nomes dos vendedores, para o relatório
    out.nomes_vendedores = []
    for (const k in vendedores) out.nomes_vendedores.push(vendedores[k])

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
