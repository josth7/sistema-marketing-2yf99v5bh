/// <reference path="../pb_data/types.d.ts" />
/**
 * AVISO AUTOMÁTICO DE LEAD NOVO (30/10) — cron `wa_aviso_lead_novo`.
 *
 * Por que existe: o agente da agência para amanhã. O aviso ao vendedor que já
 * existia só dispara na TRANSFERÊNCIA manual. Este cobre o caso de o cliente
 * chegar sozinho: todo lead novo (sem dono) recebe vendedor pelo rodízio, e o
 * vendedor recebe aviso com nome e telefone. Nenhum lead fica sem dono.
 *
 * REGRAS:
 *  - pega leads `fixture=false` com `owner_id` VAZIO e criados nas últimas 24h
 *  - escolhe o vendedor de MENOR carga ativa (mesma lógica do rodízio)
 *  - NUNCA escolhe gestão (escopo '*') nem o dono nem fixture
 *  - grava `owner_id` no lead e um evento na trilha
 *  - registra o aviso em `whatsapp_eventos` (dedupe por lead) para não repetir
 *  - NÃO enfileira mensagem de WhatsApp: o envio pela API está bloqueado
 *    (130497). O aviso aparece na tela; quando a Meta liberar, ligar o envio
 *    com uma linha (ENVIAR_WHATSAPP = true).
 *
 * JSVM: tudo INLINE, nada de helper no topo (lição de hoje).
 */

cronAdd('wa_aviso_lead_novo', '*/5 * * * *', () => {
  // quando a Meta liberar o envio, trocar para true
  const ENVIAR_WHATSAPP = false
  // instrumentação 09/11: sem isto não se sabia se o cron rodava nem onde parava
  console.log('wa_aviso_lead_novo: inicio')

  try {
    // ---------- vendedores elegíveis ----------
    const colU = $app.findCollectionByNameOrId('users')
    const colG = $app.findCollectionByNameOrId('access_grants')
    var usuarios = []
    try {
      usuarios = $app.findRecordsByFilter(colU, '', 'email', 200, 0)
    } catch (e0) {
      return
    }

    const vendedores = []
    for (const u of usuarios) {
      const email = String(u.get('email') || '')
      const nome = String(u.get('name') || '')
      if (email === '') continue
      if (email.toLowerCase().indexOf('fixture') >= 0) continue
      if (nome.toLowerCase().indexOf('fixture') >= 0) continue
      if (email.indexOf('josth') >= 0) continue

      var ehVendedor = false
      var ehGestao = false
      try {
        const gs = $app.findRecordsByFilter(
          colG,
          "user_id='" + u.id + "' && revoked_at=''",
          '',
          20,
          0,
        )
        for (const g of gs) {
          let a = []
          let sc = []
          try {
            const rawA = g.get('actions')
            a =
              Array.isArray(rawA) && rawA.length > 0 && typeof rawA[0] === 'number'
                ? JSON.parse(String.fromCharCode.apply(null, rawA))
                : typeof rawA === 'string'
                  ? JSON.parse(rawA)
                  : rawA || []
          } catch (eA) {}
          try {
            const rawS = g.get('scope_accounts')
            sc =
              Array.isArray(rawS) && rawS.length > 0 && typeof rawS[0] === 'number'
                ? JSON.parse(String.fromCharCode.apply(null, rawS))
                : typeof rawS === 'string'
                  ? JSON.parse(rawS)
                  : rawS || []
          } catch (eS) {}
          if (Array.isArray(sc) && sc.indexOf('*') >= 0) ehGestao = true
          if (a.indexOf('read_conversas') >= 0 || a.indexOf('read_leads') >= 0) ehVendedor = true
        }
      } catch (eG) {}
      if (!ehVendedor || ehGestao) continue
      // CA-3-110 (09/11): conta de teste NÃO é vendedor válido.
      // Sem isto, as 7 conexões `FIXTURE QA` entravam na lista e a validação
      // de "dono inválido" aceitava lead entregue a elas.
      if (email.indexOf('fixture') >= 0) continue
      if (nome.toLowerCase().indexOf('fixture') >= 0) continue

      // ===== TRAVA (17/11) — MESMA REGRA DO RODÍZIO =====
      // Antes bastava o GRANT de ler leads/conversas para entrar aqui como
      // "vendedor válido". Em produção isso dava 7 "vendedores" quando os
      // reais são 4: entravam a conta da agência (consultor), a conta da GOO7 e
      // a de marketing. Como este cron é quem decide se o dono de um lead é
      // VÁLIDO, um lead entregue a qualquer uma delas era considerado
      // "com dono": nunca voltava para a distribuição e NENHUM vendedor o via
      // no CRM — o lead ficava parado para sempre.
      //
      // Agora vale a mesma trava do rodízio: só é vendedor quem tem CONEXÃO
      // de vendedor ATIVA apontando para ele.
      const cxDoVendedor = $app.findRecordsByFilter(
        $app.findCollectionByNameOrId('whatsapp_conexoes'),
        "vendedor_user='" + u.id + "' && papel='vendedor' && ativo=true",
        '',
        1,
        0,
      )
      if (!cxDoVendedor || cxDoVendedor.length === 0) continue

      vendedores.push({ id: u.id, nome: nome || email, email: email })
    }
    console.log('wa_aviso_lead_novo: vendedores validos = ' + vendedores.length)
    if (vendedores.length === 0) return

    // ---------- carga ativa por vendedor ----------
    const colL = $app.findCollectionByNameOrId('crm_leads')
    var todos = []
    try {
      todos = $app.findRecordsByFilter(colL, 'fixture=false', '', 6000, 0)
    } catch (e1) {
      return
    }
    const carga = {}
    for (const l of todos) {
      const ow = String(l.get('owner_id') || '')
      if (ow === '') continue
      const st = String(l.get('status') || 'entrada_lead')
      if (st === 'venda_realizada' || st === 'finalizado' || st === 'descartado') continue
      carga[ow] = (carga[ow] || 0) + 1
    }

    // ---------- leads sem dono nas últimas 24h ----------
    const agora = new Date().getTime()
    const colEv = $app.findCollectionByNameOrId('whatsapp_eventos')

    // CA-3-110 (09/11): também entra o lead com DONO INVÁLIDO.
    // Dono que não é um dos vendedores com conexão ativa (conta de teste,
    // gestão ou agência) é o mesmo que não ter dono: ninguém atende. Foram 24
    // casos em 09/11 (CA-3-104). Aqui eles voltam para o ponto único.
    // BUG (09/11): `vendedores` guarda objetos simples {id, nome, email} —
    // usar v.get('id') aqui lança (não é registro do banco) e o cron morria
    // antes de distribuir. Por isso ele "rodava" e não fazia nada.
    const idsValidos = {}
    for (const v of vendedores) idsValidos[String(v.id || '')] = true

    // ---------- 11/11: o robô está atendendo? ----------
    // Relato da gestão (11/11, teste da Manu): o robô mandou o menu, e antes
    // de a cliente responder chegou "Quem vai te atender é Fábio… nos próximos
    // minutos" e as perguntas pararam. Causa: este cron (a cada 5 min) dava
    // dono a TODO lead sem dono — inclusive o que o robô ainda estava
    // perguntando — e a transferência marca a conversa como `transferida`,
    // que tira a conversa do robô. Agora, com o robô LIGADO, o lead que tem
    // conversa na central em triagem com mensagem nos últimos 60 min fica com
    // o robô, que transfere ao fim das perguntas. Passados 60 min sem
    // resposta, ele entra no rodízio como antes (ninguém fica sem dono).
    // Config lida pela empresa da CENTRAL (a da Gol 7 nasceu desligada).
    var roboLigado = false
    var idCentral = ''
    try {
      const cxCs = $app.findRecordsByFilter(
        $app.findCollectionByNameOrId('whatsapp_conexoes'),
        "papel='central' && ativo=true",
        '',
        10,
        0,
      )
      var centralReal = null
      for (const cC of cxCs) {
        if (String(cC.get('fixture')) !== 'true' && !centralReal) centralReal = cC
      }
      if (centralReal) {
        idCentral = centralReal.id
        var empC = ''
        try {
          empC = String(centralReal.get('empresa') || '')
        } catch (eEmpC) {}
        const cfgsC = $app.findRecordsByFilter(
          $app.findCollectionByNameOrId('atendimento_config'),
          empC !== '' ? "empresa='" + empC + "'" : '',
          '',
          200,
          0,
        )
        var maiorVC = -1
        var cfgC = null
        for (const cf of cfgsC) {
          const nV = Number(cf.get('versao') || 0)
          if (nV > maiorVC) {
            maiorVC = nV
            cfgC = cf
          }
        }
        roboLigado = !!cfgC && cfgC.get('ligado') === true
      }
    } catch (eRobo) {}
    console.log('wa_aviso_lead_novo: robo ligado = ' + roboLigado)

    var distribuidos = 0
    var esperandoRobo = 0
    for (const l of todos) {
      const ow = String(l.get('owner_id') || '')
      // ===== CORREÇÃO (23/11, relatado pelo dono) =====
      // Antes: lead COM dono válido era PULADO. O aviso existia só como
      // consequência de uma distribuição — então, quando o lead já nascia com
      // dono (rodízio na criação), o vendedor NUNCA era avisado, e sem erro.
      // Foi o que aconteceu em 20 e 21/11.
      //
      // Agora: lead com dono válido também entra aqui, só para AVISAR. O
      // `if (ja avisado) continue` logo abaixo usa a dedupe, então continua
      // avisando uma vez só. A distribuição continua sendo feita apenas para
      // quem não tem dono (o bloco de pedido de transferência mais adiante).
      var jaTemDonoValido = ow !== '' && idsValidos[ow] === true
      const criado = String(l.get('created') || '')
      if (criado === '') continue
      var idade = agora - new Date(criado).getTime()
      // janela de 30 dias: cobre a base que ficou sem dono antes da
      // distribuicao automatica existir (34 leads de 28/10 encontrados)
      if (!(idade >= 0) || idade > 30 * 86400000) {
        console.log('wa_aviso_lead_novo: lead fora da janela de 30d -> ' + l.id)
        continue
      }

      // 11/11: o robô ainda está fazendo as perguntas? então ele transfere
      if (roboLigado && idCentral !== '') {
        var emTriagem = false
        try {
          const convsT = $app.findRecordsByFilter(
            $app.findCollectionByNameOrId('whatsapp_conversas'),
            "lead='" + l.id + "' && conexao='" + idCentral + "' && estado='triagem'",
            '',
            5,
            0,
          )
          for (const cvT of convsT) {
            const ultT = new Date(
              String(cvT.get('ultima_mensagem_em') || '').replace(' ', 'T'),
            ).getTime()
            if (ultT > 0 && agora - ultT < 60 * 60000) emTriagem = true
          }
        } catch (eTri) {}
        if (emTriagem) {
          esperandoRobo++
          continue
        }
      }

      // já avisado? (dedupe por lead)
      const chave = 'aviso_lead_novo|' + l.id
      try {
        const ja = $app.findRecordsByFilter(colEv, "dedupe_key='" + chave + "'", '', 1, 0)
        if (ja && ja.length > 0) continue
      } catch (e2) {}

      // CA-3-43 (05/11) — UM LEAD, UM DONO. Este cron NÃO escolhe mais dono:
      // ele pede a atribuição ao ponto único (`whatsapp_transferencias`), que
      // aplica carteira → menor carga e grava uma vez só. Antes ele escolhia
      // aqui e o robô escolhia no `wa_roteiro_cron`, cada um com sua conta: em
      // 04/11 o mesmo lead apareceu para duas vendedoras.
      // 23/11: só PEDE distribuição quando o lead NÃO tem dono válido.
      // Lead que já nasceu com dono é apenas avisado — pedir transferência
      // dele trocaria o dono por engano.
      if (!jaTemDonoValido) {
        try {
          const colTr = $app.findCollectionByNameOrId('whatsapp_transferencias')
          const tr = new Record(colTr)
          tr.set('lead', l.id)
          tr.set('origem_pedido', 'botao')
          tr.set('motivo', 'primeiro_contato')
          tr.set('simulacao', false)
          tr.set('fixture', false)
          tr.set('detalhe', 'distribuicao automatica do lead novo (24h)')
          $app.save(tr)
          distribuidos++
        } catch (e3) {
          continue
        }
      }

      // evento na trilha do lead
      try {
        const colTr = $app.findCollectionByNameOrId('crm_lead_events')
        const ev = new Record(colTr)
        ev.set('lead_id', l.id)
        ev.set('tipo', 'status')
        // o nome do dono é lido DEPOIS, do que o ponto único gravou
        var donoNome = ''
        try {
          const ldRel = $app.findRecordById('crm_leads', l.id)
          donoNome = String(ldRel.get('vendedor_nome') || '')
        } catch (eRel) {}
        ev.set(
          'texto',
          'Distribuído automaticamente pelo rodízio' + (donoNome !== '' ? ' para ' + donoNome : ''),
        )
        ev.set('user_id', '')
        $app.save(ev)
      } catch (e4) {}

      // ---------- CA-3-110 (09/11): SÓ MARCA DEPOIS DE CONFIRMAR O DONO ----------
      // Antes, a `dedupe_key` era gravada logo após criar o pedido. Se a
      // transferência falhasse (como nos 24 órfãos de 09/11), o lead ficava
      // sem dono E sem nova tentativa — o aviso nunca mais seria dado.
      //
      // Agora: relê o lead, confirma o dono gravado e só então marca.
      // Se não houver dono: NÃO marca (tenta de novo na próxima rodada) e,
      // na 3ª falha, joga em "Precisa de ação" com o motivo.
      var donoGravado = ''
      try {
        const ldConf = $app.findRecordById('crm_leads', l.id)
        donoGravado = String(ldConf.get('owner_id') || '')
      } catch (eConf) {}
      // 23/11: se o lead JÁ tinha dono válido, não houve pedido novo — o dono
      // confirmado é o que já estava lá.
      if (jaTemDonoValido && donoGravado === '') donoGravado = ow

      if (donoGravado === '') {
        // conta as tentativas desta lead (eventos de falha)
        var tentativasLead = 0
        try {
          const colF = $app.findCollectionByNameOrId('whatsapp_eventos')
          const falhas = $app.findRecordsByFilter(
            colF,
            "evento='aviso_lead_novo_falha' && ref_id='" + l.id + "'",
            '',
            10,
            0,
          )
          tentativasLead = falhas.length
        } catch (eCont) {}

        try {
          const colF2 = $app.findCollectionByNameOrId('whatsapp_eventos')
          const evF = new Record(colF2)
          evF.set('dedupe_key', 'aviso_falha|' + l.id + '|' + String(tentativasLead + 1))
          evF.set('evento', 'aviso_lead_novo_falha')
          evF.set('session_id', '')
          evF.set('ref_id', l.id)
          evF.set('resultado', 'dono_nao_gravado')
          evF.set('codigo_erro', 'tentativa ' + String(tentativasLead + 1))
          evF.set('trace_id', '')
          evF.set('duracao_ms', 0)
          evF.set('recebido_em', new Date().toISOString())
          evF.set('fixture', false)
          $app.save(evF)
        } catch (eF) {}

        // na 3ª falha, manda para "Precisa de ação"
        if (tentativasLead + 1 >= 3) {
          try {
            const colPA = $app.findCollectionByNameOrId('precisa_acao')
            const jaPA = $app.findRecordsByFilter(
              colPA,
              "lead='" + l.id + "' && resolvido=false",
              '',
              1,
              0,
            )
            if (!jaPA || jaPA.length === 0) {
              const pa = new Record(colPA)
              pa.set('lead', l.id)
              pa.set('motivo', 'dono_nao_gravado')
              pa.set('dono_anterior', '')
              pa.set('dono_anterior_nome', '')
              pa.set('resolvido', false)
              pa.set('fixture', false)
              $app.save(pa)
            }
          } catch (ePA) {}
        }
        continue // não grava a dedupe: tenta de novo na próxima rodada
      }

      // dono confirmado: agora sim registra o aviso
      try {
        const evA = new Record(colEv)
        evA.set('dedupe_key', chave)
        evA.set('evento', 'aviso_lead_novo')
        evA.set('session_id', '')
        evA.set('ref_id', l.id)
        evA.set('resultado', ENVIAR_WHATSAPP ? 'enviado_whatsapp' : 'registrado_sem_envio')
        evA.set('codigo_erro', 'dono confirmado: ' + donoGravado.slice(0, 12))
        evA.set('trace_id', '')
        evA.set('duracao_ms', 0)
        evA.set('recebido_em', new Date().toISOString())
        evA.set('fixture', false)
        $app.save(evA)
      } catch (e5) {}
    }

    console.log(
      'wa_aviso_lead_novo: fim, distribuidos = ' +
        distribuidos +
        ' de ' +
        todos.length +
        ' lidos; com o robo = ' +
        esperandoRobo,
    )
  } catch (eTop) {}
})

// ==================== consulta: quem está sem dono ====================
routerAdd(
  'GET',
  '/backend/v1/crm/sem-dono',
  (e) => {
    // ---------- empresa ativa (CA-3-88) ----------
    // Lê os grants AQUI, no escopo da rota: `const meus` de dentro de um try
    // não existe fora dele (lança, o catch engole, o 403 não dispara).
    var empresaAtiva = ''
    try {
      var pedidaW = String(e.request.header.get('X-Empresa') || '')
      var gsW = $app.findRecordsByFilter(
        $app.findCollectionByNameOrId('access_grants'),
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )
      var empGrantW = []
      var ehDonoW = false
      for (const gW of gsW) {
        var empGW = ''
        try {
          empGW = String(gW.get('empresa') || '')
        } catch (eGW) {}
        if (empGW !== '' && empGrantW.indexOf(empGW) < 0) empGrantW.push(empGW)
        var saW = []
        try {
          var rawW = gW.get('scope_accounts')
          saW =
            Array.isArray(rawW) && rawW.length > 0 && typeof rawW[0] === 'number'
              ? JSON.parse(String.fromCharCode.apply(null, rawW))
              : typeof rawW === 'string'
                ? JSON.parse(rawW)
                : rawW || []
        } catch (eSAW) {}
        if (Array.isArray(saW) && saW.indexOf('*') >= 0) ehDonoW = true
      }
      if (pedidaW !== '') {
        if (!ehDonoW && empGrantW.indexOf(pedidaW) < 0) {
          return e.json(403, { ok: false, erro: 'sem acesso a esta empresa' })
        }
        empresaAtiva = pedidaW
      } else if (empGrantW.length > 0) {
        empresaAtiva = empGrantW[0]
      } else {
        const esW = $app.findRecordsByFilter('empresas', 'ativa=true', '', 1, 0)
        if (esW.length > 0) empresaAtiva = esW[0].id
      }
    } catch (eEmpW) {}

    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })

    const colL = $app.findCollectionByNameOrId('crm_leads')
    var todos = []
    try {
      todos = $app.findRecordsByFilter(colL, 'fixture=false && owner_id=""', '', 500, 0)
    } catch (e1) {}

    const itens = []
    for (const l of todos) {
      itens.push({
        id: l.id,
        nome: String(l.get('nome') || ''),
        telefone: String(l.get('telefone') || ''),
        origem: String(l.get('origem') || ''),
        status: String(l.get('status') || ''),
        criado: String(l.get('created') || '').slice(0, 19),
      })
    }
    return e.json(200, { ok: true, total: itens.length, itens: itens })
  },
  $apis.requireAuth(),
)
