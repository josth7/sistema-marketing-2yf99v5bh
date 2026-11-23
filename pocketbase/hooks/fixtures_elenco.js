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

// GET /backend/v1/fixtures/elenco/estado — conferência do elenco (só leitura):
// quantos leads fixture do fechamento existem na TESTE e se a conexão está ligada.
routerAdd(
  'GET',
  '/backend/v1/fixtures/elenco/estado',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    const email = String(e.auth.getString('email') || '').toLowerCase()
    if (email.indexOf('.fixture.fechamento@') < 0) {
      return e.json(403, { ok: false, erro: 'só contas do elenco de teste' })
    }
    var leads = []
    try {
      leads = $app.findRecordsByFilter(
        'crm_leads',
        "nome~'FIXTURE fechamento lead' && fixture=true",
        '',
        20,
        0,
      )
    } catch (eL) {}
    var ligada = null
    try {
      const vs = $app.findRecordsByFilter(
        'users',
        "email='vendedor.fixture.fechamento@haisan.com.br'",
        '',
        1,
        0,
      )
      if (vs.length > 0) {
        const cx = $app.findRecordsByFilter(
          'whatsapp_conexoes',
          "vendedor_user='" + vs[0].id + "' && fixture=true",
          '',
          1,
          0,
        )
        if (cx.length > 0) ligada = cx[0].getBool('ativo')
      }
    } catch (eC) {}
    // SPEC-4-003: ações (só os nomes) do grant ativo da agência real da Haisan,
    // para a prova conferir que o interruptor da TESTE não mexe nele
    var agenciaReal = null
    try {
      const gsAR = $app.findRecordsByFilter(
        'access_grants',
        "role='agencia' && revoked_at='' && empresa='466e6h3zvebl0rf'",
        '',
        5,
        0,
      )
      if (gsAR.length > 0) {
        const rAR = gsAR[0].get('actions')
        agenciaReal =
          Array.isArray(rAR) && rAR.length > 0 && typeof rAR[0] === 'number'
            ? JSON.parse(String.fromCharCode.apply(null, rAR))
            : typeof rAR === 'string'
              ? JSON.parse(rAR)
              : rAR || []
      }
    } catch (eAR) {}
    return e.json(200, {
      ok: true,
      agencia_real_acoes: agenciaReal,
      leads: leads.length,
      leads_com_empresa: leads.filter((l) => String(l.get('empresa') || '') !== '').length,
      conexao_ligada: ligada,
      email_como_propriedade_tem_fixture: String(e.auth.email || '').indexOf('.fixture.') >= 0,
    })
  },
  $apis.requireAuth(),
)
