/// <reference path="../pb_data/types.d.ts" />
// Verifica que o VENDEDOR continua vendo so o dele (privacidade 28/10 intacta)
// e que quem tem empresa no grant ve a empresa.
routerAdd(
  'GET',
  '/backend/v1/check/verif-escopo',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })
    const app = $app
    const out = { ok: true, usuarios: [] }
    for (const u of app.findRecordsByFilter(
      app.findCollectionByNameOrId('users'),
      '',
      '',
      200,
      0,
    )) {
      const em = String(u.get('email') || '')
      if (
        em.indexOf('@haisan.com.br') < 0 &&
        em.indexOf('hsgmarketing') < 0 &&
        em.indexOf('ecmm') < 0
      )
        continue
      var temEmp = false,
        temTudo = false,
        acoes = 0
      for (const g of app.findRecordsByFilter(
        app.findCollectionByNameOrId('access_grants'),
        "user_id='" + u.id + "' && revoked_at=''",
        '',
        10,
        0,
      )) {
        try {
          if (String(g.get('empresa') || '') !== '') temEmp = true
        } catch (e1) {}
        var sa = []
        try {
          const r = g.get('scope_accounts')
          sa =
            Array.isArray(r) && r.length > 0 && typeof r[0] === 'number'
              ? JSON.parse(String.fromCharCode.apply(null, r))
              : typeof r === 'string'
                ? JSON.parse(r)
                : r || []
        } catch (e2) {}
        if (Array.isArray(sa) && sa.indexOf('*') >= 0) temTudo = true
        try {
          const ra = g.get('actions')
          const a =
            Array.isArray(ra) && ra.length > 0 && typeof ra[0] === 'number'
              ? JSON.parse(String.fromCharCode.apply(null, ra))
              : typeof ra === 'string'
                ? JSON.parse(ra)
                : ra || []
          if (Array.isArray(a)) acoes = Math.max(acoes, a.length)
        } catch (e3) {}
      }
      out.usuarios.push({
        email: em,
        tem_empresa: temEmp,
        escopo_tudo: temTudo,
        acoes: acoes,
        ve: temTudo ? 'tudo' : temEmp ? 'empresa inteira' : 'so o proprio',
      })
    }
    return e.json(200, out)
  },
  $apis.requireAuth(),
)
