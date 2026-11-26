/// <reference path="../pb_data/types.d.ts" />
/**
 * MEDIÇÃO HONESTA DOS PARADOS + O ID DA SESSÃO (26/11)
 *
 * O cálculo anterior contou 2430 "parados" — mas isso é a BASE INTEIRA de
 * leads antigos, não um backlog. Lead de outubro sem resposta não é "parado",
 * é histórico encerrado. Aqui se mede só a janela que importa.
 *
 * Também se descobre o nome real do campo do id da sessão na conexão (o
 * `connection_id` voltou vazio), e o status do template na Meta.
 *
 * GET /backend/v1/check/parados2?dias=7
 */
routerAdd(
  'GET',
  '/backend/v1/check/parados2',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    const app = $app
    const dias = Number(e.request.url.query().get('dias') || 7)
    const out = { ok: true, janela_dias: dias, por_vendedor: {}, exemplos: [] }

    const nomes = {}
    try {
      for (const u of app.findRecordsByFilter('users', '', '', 400, 0)) {
        nomes[u.id] = String(u.get('name') || u.get('email') || '')
      }
    } catch (e0) {}

    // ---------- campos da conexão (para achar o id da sessão) ----------
    out.campos_conexao = []
    var central = null
    try {
      const det = app.findCollectionByNameOrId('whatsapp_conexoes')
      for (const f of det.fields || []) out.campos_conexao.push(String(f.name))
      const cs = app.findRecordsByFilter(
        'whatsapp_conexoes',
        "papel='central' && ativo=true",
        '',
        1,
        0,
      )
      if (cs.length > 0) central = cs[0]
    } catch (e1) {}

    if (central) {
      out.central = {}
      const candidatos = [
        'connection_id',
        'connectionId',
        'sessao',
        'session_id',
        'sessionId',
        'api_sessao',
        'sessao_id',
        'waba_id',
        'phone_number_id',
      ]
      for (const c of candidatos) {
        var v = ''
        try {
          v = String(central.get(c) || '')
        } catch (eV) {}
        if (v !== '') out.central[c] = v.slice(0, 26)
      }
    }

    // ---------- parados só na janela ----------
    var desde = new Date(Date.now() - dias * 86400000)
    const desdeStr = desde.toISOString().slice(0, 10) + ' 00:00'

    var leads = []
    try {
      leads = app.findRecordsByFilter(
        app.findCollectionByNameOrId('crm_leads'),
        "fixture=false && created>='" + desdeStr + "'",
        '-created',
        1000,
        0,
      )
    } catch (e2) {
      out.erro = String(e2).slice(0, 140)
      return e.json(200, out)
    }
    out.leads_na_janela = leads.length

    // última mensagem de cada lead da janela
    const ultima = {}
    try {
      for (const m of app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_mensagens'),
        "fixture=false && enviada_em>='" + desdeStr + "'",
        '-enviada_em',
        3000,
        0,
      )) {
        const lid = String(m.get('lead') || '')
        if (lid !== '' && ultima[lid] === undefined) {
          ultima[lid] = {
            direcao: String(m.get('direcao') || ''),
            quando: String(m.get('enviada_em') || ''),
            autor: String(m.get('autor') || ''),
          }
        }
      }
    } catch (e3) {}

    const agora = Date.now()
    var semDono = 0
    var parados = 0
    var semResposta = 0
    const porVend = {}

    for (const l of leads) {
      const etapa = String(l.get('status') || '')
      if (etapa === 'finalizado' || etapa === 'descartado') continue
      const dono = String(l.get('owner_id') || '')

      const u = ultima[l.id]
      var horas = 0
      if (u) {
        const t = new Date(String(u.quando).replace(' ', 'T')).getTime()
        if (t > 0) horas = Math.round((agora - t) / 3600000)
      } else {
        const t2 = new Date(String(l.get('created') || '').replace(' ', 'T')).getTime()
        if (t2 > 0) horas = Math.round((agora - t2) / 3600000)
      }

      if (dono === '') {
        semDono++
        if (out.exemplos.length < 12) {
          out.exemplos.push({
            tipo: 'SEM DONO',
            nome: String(l.get('nome') || '').slice(0, 18),
            horas: horas,
          })
        }
        continue
      }

      // parado = o cliente falou por último e ninguém respondeu há 4h+
      const clientePorUltimo = u ? u.direcao === 'entrada' : true
      if (clientePorUltimo && horas >= 4) {
        parados++
        if (u === undefined) semResposta++
        const quem = nomes[dono] || '(?)'
        if (!porVend[quem]) porVend[quem] = { parados: 0, mais_antigo_h: 0 }
        porVend[quem].parados++
        if (horas > porVend[quem].mais_antigo_h) porVend[quem].mais_antigo_h = horas
        if (out.exemplos.length < 20) {
          out.exemplos.push({
            tipo: 'PARADO',
            nome: String(l.get('nome') || '').slice(0, 18),
            dono: quem,
            horas: horas,
            ultima: u ? u.direcao : '(sem mensagem)',
          })
        }
      }
    }

    out.leads_sem_dono = semDono
    out.leads_parados = parados
    out.por_vendedor = porVend
    out.observacao =
      'So conta lead criado nos ultimos ' +
      dias +
      ' dias. O numero anterior (2430) era a base historica inteira e nao serve.'

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
