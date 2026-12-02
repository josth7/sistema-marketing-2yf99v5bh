/// <reference path="../pb_data/types.d.ts" />
// reimplantado em 02/12 (a implantação anterior caiu no meio)
/**
 * NOVA EMPRESA PELA TELA (02/12/2026, consultor).
 *
 * Pedido do Rodrigo: a gestão cria as empresas do grupo sozinha, sem depender
 * de migração (a Gol 7 foi criada pela 0170). Só os DONOS criam — a mesma regra
 * do seletor de empresa (wa_empresas.js): Josth e Anézia.
 *
 * O que faz:
 *   1. cria a empresa (ativa) com nome, apelido = nome e CNPJ (opcional);
 *   2. cria a configuração de atendimento EM BRANCO e DESLIGADA (igual à da
 *      Gol 7: sem texto, FAQ nem palavra de outra empresa);
 *   3. não cria pessoas, números de WhatsApp nem segredos: depois de criar, o
 *      dono troca para a empresa no seletor e cadastra as pessoas em Acessos
 *      (o grant nasce com a empresa ativa) e os números em Números.
 *
 * Rota:
 *   POST /backend/v1/empresas  { nome, cnpj? }  → { ok, empresa: { id, nome } }
 */
routerAdd(
  'POST',
  '/backend/v1/empresas',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })

    const email = String(e.auth.getString('email') || '').toLowerCase()
    const ehDono = email === 'anezia@haisan.com.br' || email.indexOf('josth') >= 0
    if (!ehDono) {
      return e.json(403, { ok: false, erro: 'só os donos podem criar empresa' })
    }

    var body = {}
    try {
      body = e.requestInfo().body || {}
    } catch (eB) {}
    const nome = String(body.nome || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80)
    const cnpj = String(body.cnpj || '')
      .replace(/\D/g, '')
      .slice(0, 14)
    if (nome.length < 2) return e.json(422, { ok: false, erro: 'informe o nome da empresa' })
    if (cnpj !== '' && cnpj.length !== 14) {
      return e.json(422, { ok: false, erro: 'o CNPJ precisa ter 14 números' })
    }

    // não deixa criar duas com o mesmo nome ou CNPJ
    try {
      const todas = $app.findRecordsByFilter('empresas', '', '', 500, 0)
      const alvo = nome.toLowerCase()
      for (const x of todas) {
        const n1 = String(x.get('nome') || '')
          .trim()
          .toLowerCase()
        const n2 = String(x.get('apelido') || '')
          .trim()
          .toLowerCase()
        if (n1 === alvo || n2 === alvo) {
          return e.json(409, { ok: false, erro: 'já existe uma empresa com esse nome' })
        }
        if (cnpj !== '' && String(x.get('cnpj') || '').replace(/\D/g, '') === cnpj) {
          return e.json(409, { ok: false, erro: 'já existe uma empresa com esse CNPJ' })
        }
      }
    } catch (eD) {}

    var idNova = ''
    try {
      const emp = new Record($app.findCollectionByNameOrId('empresas'))
      emp.set('nome', nome)
      emp.set('apelido', nome)
      emp.set('cnpj', cnpj)
      emp.set('ativa', true)
      emp.set('criada_em', new Date().toISOString())
      $app.save(emp)
      idNova = emp.id
    } catch (eE) {
      console.log('wa_empresas_criar: falhou criar empresa -> ' + String(eE).slice(0, 160))
      return e.json(500, { ok: false, erro: 'não consegui criar a empresa agora' })
    }

    // configuração de atendimento em branco e desligada
    try {
      const colA = $app.findCollectionByNameOrId('atendimento_config')
      const cfg = new Record(colA)
      cfg.set('versao', 1)
      cfg.set('ligado', false)
      cfg.set('usar_horario', true)
      cfg.set('hora_inicio', '08:00')
      cfg.set('hora_fim', '17:30')
      cfg.set('dias', JSON.stringify([1, 2, 3, 4, 5]))
      cfg.set('janela_min', 720)
      cfg.set('textos', JSON.stringify({}))
      cfg.set('faq', JSON.stringify([]))
      cfg.set('palavras', JSON.stringify({}))
      cfg.set('observacao', 'configuracao-modelo criada pela tela (Nova empresa)')
      cfg.set('empresa', idNova)
      $app.save(cfg)
    } catch (eC) {
      console.log(
        'wa_empresas_criar: config de atendimento nao criada -> ' + String(eC).slice(0, 160),
      )
    }

    console.log('wa_empresas_criar: empresa ' + idNova + ' criada por ' + email.slice(0, 3) + '***')
    return e.json(200, { ok: true, empresa: { id: idNova, nome: nome } })
  },
  $apis.requireAuth(),
)
