/// <reference path="../pb_data/types.d.ts" />
routerAdd(
  'GET',
  '/backend/v1/check/dest-emails',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })
    const out = { ok: true, destinatarios: [], vendedores_no_sistema: [] }
    var cfg = null
    for (const v of $app.findRecordsByFilter('admin_config', '', '', 200, 0))
      if (!cfg || Number(v.get('versao') || 0) > Number(cfg.get('versao') || 0)) cfg = v
    if (!cfg) return e.json(200, out)
    var ids = []
    try {
      const r = cfg.get('email_destinatarios')
      ids =
        Array.isArray(r) && r.length > 0 && typeof r[0] === 'number'
          ? JSON.parse(String.fromCharCode.apply(null, r))
          : typeof r === 'string'
            ? JSON.parse(r)
            : r || []
    } catch (e1) {}
    for (const uid of Array.isArray(ids) ? ids : []) {
      try {
        const u = $app.findRecordById('users', String(uid))
        out.destinatarios.push({
          id: String(uid).slice(0, 10),
          nome: String(u.get('name') || ''),
          email: String(u.get('email') || ''),
        })
      } catch (e2) {
        out.destinatarios.push({ id: String(uid).slice(0, 10), erro: 'nao encontrado' })
      }
    }
    // todos os vendedores ativos com email
    for (const c of $app.findRecordsByFilter(
      $app.findCollectionByNameOrId('whatsapp_conexoes'),
      "papel='vendedor' && ativo=true && fixture=false",
      '',
      20,
      0,
    )) {
      const uid = String(c.get('vendedor_user') || '')
      try {
        const u = $app.findRecordById('users', uid)
        out.vendedores_no_sistema.push({
          nome: String(c.get('nome_exibicao') || ''),
          email: String(u.get('email') || ''),
        })
      } catch (e3) {}
    }
    return e.json(200, out)
  },
  $apis.requireAuth(),
)
