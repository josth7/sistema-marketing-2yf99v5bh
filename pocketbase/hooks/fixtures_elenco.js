/// <reference path="../pb_data/types.d.ts" />
/**
 * Fixtures do elenco de teste do fechamento (SPEC-4-001, 23/11).
 *
 * POST /backend/v1/fixtures/elenco/conexao  { "ativo": true|false }
 *   Liga ou desliga SÓ a conexão de WhatsApp `fixture=true` do vendedor
 *   fixture do fechamento (empresa TESTE). Usada pelas provas: a conexão fica
 *   ligada só durante o teste de escopo e é desligada no `finally`.
 *   Só a conta gestao.fixture.fechamento pode chamar. Não envia nada, não
 *   toca em conexão real.
 */
routerAdd(
  'POST',
  '/backend/v1/fixtures/elenco/conexao',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    const email = String(e.auth.getString('email') || '').toLowerCase()
    if (email !== 'gestao.fixture.fechamento@haisan.com.br') {
      return e.json(403, { ok: false, erro: 'só a conta fixture de gestão do fechamento' })
    }
    const body = e.requestInfo().body || {}
    const ligar = body.ativo === true
    var vend = null
    try {
      const vs = $app.findRecordsByFilter(
        'users',
        "email='vendedor.fixture.fechamento@haisan.com.br'",
        '',
        1,
        0,
      )
      if (vs.length > 0) vend = vs[0]
    } catch (eV) {}
    if (!vend) return e.json(404, { ok: false, erro: 'vendedor fixture não existe' })
    const cx = $app.findRecordsByFilter(
      'whatsapp_conexoes',
      "vendedor_user='" + vend.id + "' && fixture=true && papel='vendedor'",
      '',
      5,
      0,
    )
    if (cx.length === 0) return e.json(404, { ok: false, erro: 'conexão fixture não existe' })
    for (const c of cx) {
      c.set('ativo', ligar)
      $app.save(c)
    }
    return e.json(200, { ok: true, ativo: ligar, conexoes: cx.length })
  },
  $apis.requireAuth(),
)
