/// <reference path="../pb_data/types.d.ts" />
routerAdd(
  'GET',
  '/backend/v1/check/cfg-adm',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })
    const out = { ok: true, versoes: [], atual: null }
    try {
      for (const v of $app.findRecordsByFilter('admin_config', '', '', 200, 0)) {
        var dest = []
        try {
          const r = v.get('email_destinatarios')
          dest =
            Array.isArray(r) && r.length > 0 && typeof r[0] === 'number'
              ? JSON.parse(String.fromCharCode.apply(null, r))
              : typeof r === 'string'
                ? JSON.parse(r)
                : r || []
        } catch (e1) {}
        out.versoes.push({
          id: v.id.slice(0, 8),
          versao: Number(v.get('versao') || 0),
          email_ativo: v.get('email_ativo') === true,
          destinatarios: Array.isArray(dest) ? dest.length : 0,
          criado: String(v.get('created') || '').slice(0, 16),
        })
      }
      // o "atual" e o de maior versao (a mesma regra do cron)
      var melhor = null
      for (const v of $app.findRecordsByFilter('admin_config', '', '', 200, 0)) {
        if (!melhor || Number(v.get('versao') || 0) > Number(melhor.get('versao') || 0)) melhor = v
      }
      if (melhor) {
        var d2 = []
        try {
          const r2 = melhor.get('email_destinatarios')
          d2 =
            Array.isArray(r2) && r2.length > 0 && typeof r2[0] === 'number'
              ? JSON.parse(String.fromCharCode.apply(null, r2))
              : typeof r2 === 'string'
                ? JSON.parse(r2)
                : r2 || []
        } catch (e2) {}
        out.atual = {
          versao: Number(melhor.get('versao') || 0),
          email_ativo: melhor.get('email_ativo') === true,
          destinatarios: Array.isArray(d2) ? d2.length : 0,
          empresa: String(melhor.get('empresa') || '').slice(0, 10),
        }
        out.decisao =
          melhor.get('email_ativo') === true && Array.isArray(d2) && d2.length > 0
            ? 'o cron VAI enviar'
            : 'o cron NAO envia (email_ativo=false ou sem destinatarios)'
      } else out.decisao = 'sem admin_config — o cron sai na primeira linha'
    } catch (e3) {
      out.erro = String(e3).slice(0, 120)
    }
    return e.json(200, out)
  },
  $apis.requireAuth(),
)
