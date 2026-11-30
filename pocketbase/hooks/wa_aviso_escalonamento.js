/// <reference path="../pb_data/types.d.ts" />
/**
 * AVISO ESCALONADO QUANDO O VENDEDOR NÃO ATENDE (pedido da Haisan no grupo,
 * 30/11 10h23). Feito pelo consultor em 30/11. Migração 0200.
 *
 * O primeiro aviso ao vendedor já existe (transferência → aviso pela central,
 * `whatsapp_transferencias.js`; "esperando" e "cliente respondeu na central").
 * Este arquivo faz o resto do pedido:
 *   1. SEGUNDO ALERTA ao vendedor: o cliente segue sem atendimento N minutos
 *      depois de ser passado a ele → a central manda novo aviso ao vendedor;
 *   2. AVISO À GESTÃO: segue sem atendimento M minutos depois do segundo alerta
 *      → a central avisa quem a gestão escolheu E o cliente aparece na lista
 *      "Sem atendimento no prazo" (Vendas > Precisa de ação), porque o WhatsApp
 *      da gestão pode estar sem a janela de 24 h.
 *
 * Mesmas travas dos avisos de hoje:
 *   - mesmo caminho de envio (fila `whatsapp_envios`, motivo `aviso_vendedor`,
 *     da central da empresa); modelo `modelo_aviso_vendedor` da central se
 *     houver; sem modelo e sem janela de 24 h o aviso fica GUARDADO e o cron
 *     `wa_avisos_retidos` solta quando a pessoa falar com a central;
 *   - dedupe por lead/etapa (nunca repete);
 *   - não avisa se alguém da equipe já respondeu o cliente (vendedor ou central),
 *     se o lead mudou de etapa no funil, foi marcado como contatado ou mudou de
 *     dono; aviso guardado de cliente que foi atendido é cancelado;
 *   - não avisa enquanto a IA está atendendo a conversa;
 *   - só no horário de atendimento da empresa (se a opção estiver ligada);
 *   - separação por empresa: config, central, vendedor e gestão da empresa do lead.
 *
 * Configuração: Administração > "Aviso quando o vendedor não atende"
 * (`aviso_escalonamento_config`, uma linha por empresa). Sem linha ou com a
 * chave desligada, nada acontece. Só entram leads passados ao vendedor DEPOIS
 * de a chave ser ligada (não manda o atraso antigo).
 *
 * Rotas (login; só gestão: escopo '*', cargo de gestão, manage_access,
 * manage_atendimento ou manage_leads):
 *   GET  /backend/v1/admin/escalonamento
 *   POST /backend/v1/admin/escalonamento   { ativo, minutos_segundo_alerta,
 *                                           minutos_gestao, destinatarios[], so_horario }
 *   GET  /backend/v1/gestao/sem-atendimento
 *   POST /backend/v1/gestao/sem-atendimento/{id}/resolver
 * Cron: `wa_aviso_escalonamento`, a cada 2 minutos.
 * JSVM: lógica INLINE em cada callback.
 */

cronAdd('wa_aviso_escalonamento', '*/2 * * * *', () => {
  try {
    const app = $app
    const URL_APP = 'https://sistema-marketing-1f51e.goskip.app'
    const agora = Date.now()
    function lerL(raw) {
      try {
        if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number') {
          return JSON.parse(String.fromCharCode.apply(null, raw))
        }
        if (typeof raw === 'string') return JSON.parse(raw)
        return raw || []
      } catch (err) {
        return []
      }
    }
    function iso(ms) {
      return new Date(ms).toISOString().replace('T', ' ').slice(0, 19)
    }
    function ms(v) {
      const t = new Date(String(v || '').replace(' ', 'T')).getTime()
      return isNaN(t) ? 0 : t
    }
    function tempo(min) {
      if (min < 60) return min + ' min'
      const h = Math.floor(min / 60)
      const r = min % 60
      return h + 'h' + (r > 0 ? String(r).padStart(2, '0') : '')
    }
    function digitos(t) {
      var d = String(t || '').replace(/\D/g, '')
      if (d !== '' && d.indexOf('55') !== 0 && (d.length === 10 || d.length === 11)) d = '55' + d
      return d
    }
    function telBonito(d) {
      if (d.length === 13) return '(' + d.slice(2, 4) + ') ' + d.slice(4, 9) + '-' + d.slice(9)
      if (d.length === 12) return '(' + d.slice(2, 4) + ') ' + d.slice(4, 8) + '-' + d.slice(8)
      return d
    }

    var cfgs = []
    try {
      cfgs = app.findRecordsByFilter('aviso_escalonamento_config', 'ativo=true', '', 50, 0)
    } catch (e0) {
      return
    }
    if (!cfgs || cfgs.length === 0) return

    for (const cfg of cfgs) {
      const emp = String(cfg.get('empresa') || '')
      const fx = cfg.get('fixture') === true
      if (emp === '') continue
      const N = Math.max(1, Number(cfg.get('minutos_segundo_alerta') || 30))
      const M = Math.max(1, Number(cfg.get('minutos_gestao') || 60))
      const destinos = lerL(cfg.get('destinatarios'))
      const soHorario = cfg.get('so_horario') !== false
      const ligadoEm = ms(cfg.get('ligado_em'))
      var cont = {
        novos: 0,
        segundo: 0,
        gestao: 0,
        atendidos: 0,
        encerrados: 0,
        guardados_cancelados: 0,
      }

      // ---------- horário de atendimento da empresa ----------
      var dentro = true
      try {
        var cfgA = null
        for (const c of app.findRecordsByFilter(
          'atendimento_config',
          "empresa='" + emp + "'",
          '',
          200,
          0,
        )) {
          if (!cfgA || Number(c.get('versao') || 0) > Number(cfgA.get('versao') || 0)) cfgA = c
        }
        const ini = cfgA ? String(cfgA.get('hora_inicio') || '08:00') : '08:00'
        const fim = cfgA ? String(cfgA.get('hora_fim') || '17:30') : '17:30'
        const br = new Date(agora - 3 * 3600000)
        const dia = br.getUTCDay()
        const hhmm =
          String(br.getUTCHours()).padStart(2, '0') +
          ':' +
          String(br.getUTCMinutes()).padStart(2, '0')
        var diaUtil = dia >= 1 && dia <= 5
        const diasTxt = cfgA ? String(cfgA.get('dias') || '') : ''
        if (diasTxt !== '') {
          try {
            const l = JSON.parse(diasTxt)
            if (Array.isArray(l)) diaUtil = l.indexOf(dia) >= 0
          } catch (eD) {}
        }
        dentro = diaUtil && hhmm >= ini && hhmm <= fim
      } catch (eH) {}

      // ---------- central da empresa (teste × real) ----------
      var central = null
      try {
        for (const c of app.findRecordsByFilter(
          'whatsapp_conexoes',
          "papel='central' && ativo=true && fixture=" + (fx ? 'true' : 'false'),
          '',
          20,
          0,
        )) {
          const ec = String(c.get('empresa') || '')
          if (ec === emp) {
            central = c
            break
          }
          if (ec === '' && !central) central = c
        }
      } catch (eC) {}

      const enviar = function (leadId, destino, texto, vars, chave) {
        if (!central) return 'sem_central'
        if (destino.length < 12) return 'sem_numero'
        try {
          const ja = app.findRecordsByFilter(
            'whatsapp_envios',
            "dedupe_key='" + chave + "'",
            '',
            1,
            0,
          )
          if (ja && ja.length > 0) return String(ja[0].get('estado') || 'ja_existia')
        } catch (eJ) {}
        const modelo = String(central.get('modelo_aviso_vendedor') || '')
        var janela = false
        try {
          const mJ = app.findRecordsByFilter(
            'whatsapp_mensagens',
            "conexao='" +
              central.id +
              "' && direcao='entrada' && contato_telefone~'" +
              destino.slice(-8) +
              "' && created>='" +
              iso(agora - 24 * 3600000) +
              "'",
            '',
            1,
            0,
          )
          janela = !!(mJ && mJ.length > 0)
        } catch (eJa) {}
        const env = new Record(app.findCollectionByNameOrId('whatsapp_envios'))
        env.set('lead', leadId)
        env.set('conexao', String(central.id))
        env.set('destino_telefone', destino)
        env.set('motivo', 'aviso_vendedor')
        env.set('texto', texto.slice(0, 3900))
        if (modelo !== '') {
          env.set('modo', 'modelo')
          env.set('modelo_nome', modelo)
          env.set('legenda', vars.map((v) => String(v || '').replace(/\|/g, '/')).join('|'))
        } else {
          env.set('modo', 'texto')
        }
        const estado = modelo !== '' || janela ? 'pendente' : 'fora_da_janela_sem_modelo'
        env.set('estado', estado)
        env.set('tentativas', 0)
        env.set('dedupe_key', chave)
        env.set('fixture', fx)
        env.set('empresa', emp)
        env.set('criado_por', 'cron_escalonamento')
        app.save(env)
        return estado
      }

      // ---------- 1. leads passados a um vendedor depois de ligar a chave ----------
      const desde = Math.max(ligadoEm, agora - 48 * 3600000)
      var trs = []
      try {
        trs = app.findRecordsByFilter(
          'whatsapp_transferencias',
          "simulacao=false && vendedor_user!='' && regra!='manutencao' && estado!='duplicada' && estado!='dono_invalido' && fixture=" +
            (fx ? 'true' : 'false') +
            " && created>='" +
            iso(desde) +
            "'",
          '',
          500,
          0,
        )
      } catch (eT) {}
      for (const t of trs) {
        try {
          const ja = app.findRecordsByFilter(
            'aviso_escalonamentos',
            "transferencia='" + t.id + "'",
            '',
            1,
            0,
          )
          if (ja.length > 0) continue
          const lid = String(t.get('lead') || '')
          var lead = null
          try {
            lead = app.findRecordById('crm_leads', lid)
          } catch (eL) {}
          if (!lead || String(lead.get('empresa') || '') !== emp) continue
          if ((lead.get('fixture') === true) !== fx) continue
          // já há um escalonamento aberto para este lead: não abre outro
          const aberto = app.findRecordsByFilter(
            'aviso_escalonamentos',
            "lead='" + lid + "' && (etapa='aguardando' || etapa='segundo_alerta')",
            '',
            1,
            0,
          )
          if (aberto.length > 0) continue
          const r = new Record(app.findCollectionByNameOrId('aviso_escalonamentos'))
          r.set('empresa', emp)
          r.set('fixture', fx)
          r.set('lead', lid)
          r.set('transferencia', t.id)
          r.set('vendedor_user', String(t.get('vendedor_user') || ''))
          r.set('vendedor_nome', String(t.get('vendedor_nome') || ''))
          r.set('cliente_nome', String(lead.get('nome') || '').slice(0, 200))
          r.set('cliente_telefone', String(lead.get('telefone') || '').slice(0, 40))
          r.set('inicio', String(t.get('created') || ''))
          r.set('etapa', 'aguardando')
          r.set('resolvido', false)
          app.save(r)
          cont.novos++
        } catch (eN) {}
      }

      // ---------- 2. andamento de cada escalonamento aberto ----------
      var abertos = []
      try {
        abertos = app.findRecordsByFilter(
          'aviso_escalonamentos',
          "empresa='" +
            emp +
            "' && fixture=" +
            (fx ? 'true' : 'false') +
            " && (etapa='aguardando' || etapa='segundo_alerta')",
          '',
          500,
          0,
        )
      } catch (eA) {}
      for (const esc of abertos) {
        try {
          const lid = String(esc.get('lead') || '')
          const vid = String(esc.get('vendedor_user') || '')
          const inicio = ms(esc.get('inicio'))
          var lead = null
          try {
            lead = app.findRecordById('crm_leads', lid)
          } catch (eL2) {}
          const fechar = function (etapa, motivo) {
            esc.set('etapa', etapa)
            esc.set('motivo_fim', motivo)
            if (etapa === 'atendido') esc.set('atendido_em', new Date(agora).toISOString())
            app.save(esc)
            // aviso deste escalonamento que ficou guardado sem janela: cancela
            try {
              for (const g of app.findRecordsByFilter(
                'whatsapp_envios',
                "lead='" +
                  lid +
                  "' && estado='fora_da_janela_sem_modelo' && (dedupe_key~'escala2|" +
                  esc.id +
                  "' || dedupe_key~'escala_gestao|" +
                  esc.id +
                  "')",
                '',
                20,
                0,
              )) {
                g.set('estado', 'erro_definitivo')
                g.set('ultimo_erro', 'cancelado: ' + motivo.slice(0, 40))
                app.save(g)
                cont.guardados_cancelados++
              }
            } catch (eG) {}
          }
          if (!lead) {
            fechar('encerrado', 'lead apagado')
            cont.encerrados++
            continue
          }
          if (String(lead.get('owner_id') || '') !== vid) {
            fechar('encerrado', 'lead mudou de dono')
            cont.encerrados++
            continue
          }
          // ---- já foi atendido? ----
          var atendido = ''
          const st = String(lead.get('status') || '')
          if (
            [
              'orcamento',
              'negociacao',
              'aguardando_pagamento',
              'venda_realizada',
              'producao',
              'finalizado',
              'descartado',
            ].indexOf(st) >= 0
          )
            atendido = 'lead avançou no funil (' + st + ')'
          if (atendido === '' && ms(lead.get('recontato_em')) > inicio)
            atendido = 'marcado como contatado'
          if (atendido === '' && ms(lead.get('etapa_manual_em')) > inicio)
            atendido = 'etapa mudada à mão'
          const tel = digitos(lead.get('telefone'))
          if (atendido === '' && tel.length >= 8) {
            try {
              const resp = app.findRecordsByFilter(
                'whatsapp_mensagens',
                "direcao='saida' && (autor='vendedor' || autor='equipe_central') && contato_telefone~'" +
                  tel.slice(-8) +
                  "' && created>'" +
                  iso(inicio) +
                  "'",
                '',
                1,
                0,
              )
              if (resp && resp.length > 0) atendido = 'equipe respondeu o cliente'
            } catch (eR) {}
          }
          if (atendido !== '') {
            fechar('atendido', atendido)
            cont.atendidos++
            continue
          }
          // ---- IA atendendo a conversa: espera ----
          var iaAtiva = false
          try {
            iaAtiva =
              app.findRecordsByFilter(
                'whatsapp_conversas',
                "lead='" + lid + "' && estado='ia_ativa'",
                '',
                1,
                0,
              ).length > 0
          } catch (eIa) {}
          if (iaAtiva) continue
          if (soHorario && !dentro) continue

          const nome = String(lead.get('nome') || '').trim() || 'Cliente'
          const telFmt = telBonito(tel)
          var primCli = nome.split(/\s+/)[0] || ''
          if (/\d/.test(primCli)) primCli = ''
          const vendNome = String(esc.get('vendedor_nome') || '') || 'o vendedor'
          var cxV = null
          try {
            const cs = app.findRecordsByFilter(
              'whatsapp_conexoes',
              "vendedor_user='" +
                vid +
                "' && papel='vendedor' && ativo=true && fixture=" +
                (fx ? 'true' : 'false') +
                " && (empresa='" +
                emp +
                "' || empresa='')",
              '',
              1,
              0,
            )
            if (cs.length > 0) cxV = cs[0]
          } catch (eCx) {}
          const primVend = cxV
            ? String(cxV.get('vendedor_nome_publico') || '').trim() || vendNome.split(/\s+/)[0]
            : vendNome.split(/\s+/)[0]
          const msgCli =
            'Oi' +
            (primCli !== '' ? ' ' + primCli : '') +
            '! Aqui é ' +
            (primVend || 'o time de vendas') +
            ' da Haisan. Recebi seu contato pelo nosso atendimento, como posso te ajudar?'
          const linkCli =
            tel.length >= 12
              ? 'https://wa.me/' + tel + '?text=' + encodeURIComponent(msgCli)
              : URL_APP + '/conversas'

          const etapa = String(esc.get('etapa') || '')
          if (etapa === 'aguardando') {
            const passou = Math.round((agora - inicio) / 60000)
            if (passou < N) continue
            const destV = cxV ? digitos(cxV.get('numero')) : ''
            const texto =
              '⏰ ' +
              (primVend ? primVend + ', o' : 'O') +
              ' cliente *' +
              nome +
              '* (' +
              telFmt +
              ') ainda está esperando seu atendimento. Ele foi passado para você há ' +
              tempo(passou) +
              '.\n\n' +
              'Chame agora pelo seu WhatsApp: ' +
              linkCli +
              '\nConversa no sistema: ' +
              URL_APP +
              '/conversas'
            const est = enviar(
              lid,
              destV,
              texto,
              [
                primVend || 'vendedor',
                nome,
                telFmt,
                'SEGUNDO AVISO: ainda sem atendimento há ' + tempo(passou),
                linkCli,
              ],
              'escala2|' + esc.id,
            )
            esc.set('etapa', 'segundo_alerta')
            esc.set('segundo_alerta_em', new Date(agora).toISOString())
            esc.set('segundo_alerta_estado', est)
            app.save(esc)
            try {
              const ev = new Record(app.findCollectionByNameOrId('crm_lead_events'))
              ev.set('lead_id', lid)
              ev.set('tipo', 'nota')
              ev.set(
                'texto',
                'Segundo aviso ao vendedor (' +
                  vendNome +
                  '): cliente sem atendimento há ' +
                  tempo(passou) +
                  ' (' +
                  est +
                  ').',
              )
              ev.set('fixture', fx)
              app.save(ev)
            } catch (eEv) {}
            cont.segundo++
            continue
          }
          if (etapa === 'segundo_alerta') {
            const desde2 = ms(esc.get('segundo_alerta_em'))
            if (Math.round((agora - desde2) / 60000) < M) continue
            const passou = Math.round((agora - inicio) / 60000)
            const estados = []
            for (const uid of Array.isArray(destinos) ? destinos : []) {
              var telG = ''
              var nomeG = ''
              try {
                const u = app.findRecordById('users', String(uid))
                nomeG = String(u.get('name') || '').trim()
              } catch (eU) {
                continue
              }
              try {
                const cg = app.findRecordsByFilter(
                  'whatsapp_conexoes',
                  "vendedor_user='" + String(uid) + "' && fixture=" + (fx ? 'true' : 'false'),
                  '',
                  3,
                  0,
                )
                if (cg.length > 0) telG = digitos(cg[0].get('numero'))
              } catch (eCg) {}
              if (telG === '' && nomeG !== '') {
                try {
                  const prim = nomeG.toLowerCase().split(/\s+/)[0]
                  for (const ni of app.findRecordsByFilter(
                    'whatsapp_numeros_internos',
                    '',
                    '',
                    300,
                    0,
                  )) {
                    if (
                      String(ni.get('rotulo') || '')
                        .toLowerCase()
                        .indexOf(prim) >= 0
                    ) {
                      telG = digitos(ni.get('numero'))
                      break
                    }
                  }
                } catch (eNi) {}
              }
              const primG = (nomeG.split(/\s+/)[0] || '').replace(/\d/g, '')
              const textoG =
                '⚠️ ' +
                (primG ? primG + ', c' : 'C') +
                'liente sem atendimento: *' +
                nome +
                '* (' +
                telFmt +
                '), passado para ' +
                vendNome +
                ' há ' +
                tempo(passou) +
                '. O vendedor já recebeu 2 avisos.\n\n' +
                'Veja em Precisa de ação: ' +
                URL_APP +
                '/precisa-acao'
              const est =
                telG === ''
                  ? 'sem_numero'
                  : enviar(
                      lid,
                      telG,
                      textoG,
                      [
                        primG || 'gestão',
                        nome,
                        telFmt,
                        'sem atendimento de ' + vendNome + ' há ' + tempo(passou),
                        URL_APP + '/precisa-acao',
                      ],
                      'escala_gestao|' + esc.id + '|' + telG,
                    )
              estados.push((primG || 'gestão') + ': ' + est)
            }
            esc.set('etapa', 'gestao')
            esc.set('gestao_em', new Date(agora).toISOString())
            esc.set(
              'gestao_estado',
              (estados.length > 0 ? estados.join('; ') : 'ninguém escolhido para receber').slice(
                0,
                120,
              ),
            )
            app.save(esc)
            try {
              const ev = new Record(app.findCollectionByNameOrId('crm_lead_events'))
              ev.set('lead_id', lid)
              ev.set('tipo', 'nota')
              ev.set(
                'texto',
                'Gestão avisada: cliente sem atendimento de ' +
                  vendNome +
                  ' há ' +
                  tempo(passou) +
                  '. Está em Precisa de ação.',
              )
              ev.set('fixture', fx)
              app.save(ev)
            } catch (eEv2) {}
            cont.gestao++
          }
        } catch (eEsc) {
          console.log(
            'wa_aviso_escalonamento: falhou ' + esc.id + ' -> ' + String(eEsc).slice(0, 140),
          )
        }
      }
      if (cont.novos + cont.segundo + cont.gestao + cont.atendidos + cont.encerrados > 0) {
        console.log(
          'wa_aviso_escalonamento: empresa ' +
            emp +
            (fx ? ' (teste)' : '') +
            ' novos=' +
            cont.novos +
            ' segundo_alerta=' +
            cont.segundo +
            ' gestao=' +
            cont.gestao +
            ' atendidos=' +
            cont.atendidos +
            ' encerrados=' +
            cont.encerrados +
            ' guardados_cancelados=' +
            cont.guardados_cancelados +
            (central ? '' : ' (SEM CENTRAL)') +
            (dentro ? '' : ' (fora do horario)'),
        )
      }
    }
  } catch (eTop) {
    console.log('wa_aviso_escalonamento: falhou -> ' + String(eTop).slice(0, 160))
  }
})

routerAdd(
  'GET',
  '/backend/v1/admin/escalonamento',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    function lerL(raw) {
      try {
        if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number')
          return JSON.parse(String.fromCharCode.apply(null, raw))
        if (typeof raw === 'string') return JSON.parse(raw)
        return raw || []
      } catch (err) {
        return []
      }
    }
    const hoje = new Date().toISOString().slice(0, 10)
    var acoes = []
    var papeis = []
    var ehDono = false
    var empGrant = []
    try {
      for (const g of $app.findRecordsByFilter(
        'access_grants',
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )) {
        const de = String(g.get('valid_from') || '')
        const ate = String(g.get('valid_until') || '')
        if (de !== '' && de.slice(0, 10) > hoje) continue
        if (ate !== '' && ate.slice(0, 10) < hoje) continue
        for (const a of lerL(g.get('actions'))) if (acoes.indexOf(a) < 0) acoes.push(a)
        papeis.push(String(g.get('role') || ''))
        if (lerL(g.get('scope_accounts')).indexOf('*') >= 0) ehDono = true
        const eg = String(g.get('empresa') || '')
        if (eg !== '' && empGrant.indexOf(eg) < 0) empGrant.push(eg)
      }
    } catch (eG) {}
    const gestao =
      ehDono ||
      papeis.indexOf('management') >= 0 ||
      papeis.indexOf('gestao') >= 0 ||
      acoes.indexOf('manage_access') >= 0 ||
      acoes.indexOf('manage_atendimento') >= 0 ||
      acoes.indexOf('manage_leads') >= 0
    if (!gestao) return e.json(403, { ok: false, erro: 'só a gestão' })
    var empresa = ''
    var pedida = ''
    try {
      pedida = String(e.request.header.get('X-Empresa') || '')
    } catch (eH) {}
    if (pedida !== '') {
      if (!ehDono && empGrant.indexOf(pedida) < 0)
        return e.json(403, { ok: false, erro: 'sem acesso a esta empresa' })
      empresa = pedida
    } else if (empGrant.length > 0) {
      empresa = empGrant[0]
    } else {
      try {
        const es = $app.findRecordsByFilter('empresas', 'ativa=true', '', 1, 0)
        if (es.length > 0) empresa = es[0].id
      } catch (eE) {}
    }
    if (empresa === '') return e.json(422, { ok: false, erro: 'empresa não identificada' })
    var email = ''
    try {
      email = String($app.findRecordById('users', e.auth.id).get('email') || '')
    } catch (eU) {}
    const ehFixture = email.toLowerCase().indexOf('fixture') >= 0

    var cfg = null
    try {
      const cs = $app.findRecordsByFilter(
        'aviso_escalonamento_config',
        "empresa='" + empresa.replace(/'/g, '') + "' && fixture=" + (ehFixture ? 'true' : 'false'),
        '',
        1,
        0,
      )
      if (cs.length > 0) cfg = cs[0]
    } catch (eC) {}

    // pessoas da gestão desta empresa (quem pode receber o aviso)
    const pessoas = []
    try {
      const vistos = {}
      for (const g of $app.findRecordsByFilter('access_grants', "revoked_at=''", '', 2000, 0)) {
        const uid = String(g.get('user_id') || '')
        if (uid === '' || vistos[uid]) continue
        const eg = String(g.get('empresa') || '')
        const sa = lerL(g.get('scope_accounts'))
        const tudo = sa.indexOf('*') >= 0
        if (eg !== empresa && !tudo) continue
        const ac = lerL(g.get('actions'))
        const rl = String(g.get('role') || '')
        if (rl === 'agencia' || rl === 'leitor') continue
        const ehG =
          tudo ||
          rl === 'management' ||
          rl === 'gestao' ||
          ac.indexOf('manage_access') >= 0 ||
          ac.indexOf('manage_atendimento') >= 0 ||
          ac.indexOf('manage_leads') >= 0
        if (!ehG) continue
        var u = null
        try {
          u = $app.findRecordById('users', uid)
        } catch (eU2) {}
        if (!u) continue
        const em = String(u.get('email') || '').toLowerCase()
        if (em.indexOf('fixture') >= 0 !== ehFixture) continue
        vistos[uid] = true
        const nome = String(u.get('name') || '').trim() || 'Sem nome'
        var temNumero = false
        try {
          const cg = $app.findRecordsByFilter(
            'whatsapp_conexoes',
            "vendedor_user='" + uid + "'",
            '',
            1,
            0,
          )
          temNumero =
            cg.length > 0 && String(cg[0].get('numero') || '').replace(/\D/g, '').length >= 10
        } catch (eCg) {}
        if (!temNumero) {
          try {
            const prim = nome.toLowerCase().split(/\s+/)[0]
            for (const ni of $app.findRecordsByFilter(
              'whatsapp_numeros_internos',
              '',
              '',
              300,
              0,
            )) {
              if (
                String(ni.get('rotulo') || '')
                  .toLowerCase()
                  .indexOf(prim) >= 0
              ) {
                temNumero = true
                break
              }
            }
          } catch (eNi) {}
        }
        pessoas.push({ id: uid, nome: nome, tem_numero: temNumero })
      }
    } catch (eP) {}
    pessoas.sort(function (a, b) {
      return a.nome.localeCompare(b.nome)
    })
    return e.json(200, {
      ok: true,
      empresa: empresa,
      config: {
        ativo: cfg ? cfg.get('ativo') === true : false,
        minutos_segundo_alerta: cfg ? Number(cfg.get('minutos_segundo_alerta') || 30) : 30,
        minutos_gestao: cfg ? Number(cfg.get('minutos_gestao') || 60) : 60,
        destinatarios: cfg ? lerL(cfg.get('destinatarios')) : [],
        so_horario: cfg ? cfg.get('so_horario') !== false : true,
        ligado_em: cfg ? String(cfg.get('ligado_em') || '') : '',
        atualizado_por_nome: cfg ? String(cfg.get('atualizado_por_nome') || '') : '',
        atualizado_em: cfg ? String(cfg.get('updated') || '') : '',
        existe: !!cfg,
      },
      pessoas: pessoas,
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/admin/escalonamento',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    function lerL(raw) {
      try {
        if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number')
          return JSON.parse(String.fromCharCode.apply(null, raw))
        if (typeof raw === 'string') return JSON.parse(raw)
        return raw || []
      } catch (err) {
        return []
      }
    }
    const hoje = new Date().toISOString().slice(0, 10)
    var acoes = []
    var papeis = []
    var ehDono = false
    var empGrant = []
    try {
      for (const g of $app.findRecordsByFilter(
        'access_grants',
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )) {
        const de = String(g.get('valid_from') || '')
        const ate = String(g.get('valid_until') || '')
        if (de !== '' && de.slice(0, 10) > hoje) continue
        if (ate !== '' && ate.slice(0, 10) < hoje) continue
        for (const a of lerL(g.get('actions'))) if (acoes.indexOf(a) < 0) acoes.push(a)
        papeis.push(String(g.get('role') || ''))
        if (lerL(g.get('scope_accounts')).indexOf('*') >= 0) ehDono = true
        const eg = String(g.get('empresa') || '')
        if (eg !== '' && empGrant.indexOf(eg) < 0) empGrant.push(eg)
      }
    } catch (eG) {}
    const gestao =
      ehDono ||
      papeis.indexOf('management') >= 0 ||
      papeis.indexOf('gestao') >= 0 ||
      acoes.indexOf('manage_access') >= 0 ||
      acoes.indexOf('manage_atendimento') >= 0 ||
      acoes.indexOf('manage_leads') >= 0
    if (!gestao) return e.json(403, { ok: false, erro: 'só a gestão altera este aviso' })
    var empresa = ''
    var pedida = ''
    try {
      pedida = String(e.request.header.get('X-Empresa') || '')
    } catch (eH) {}
    if (pedida !== '') {
      if (!ehDono && empGrant.indexOf(pedida) < 0)
        return e.json(403, { ok: false, erro: 'sem acesso a esta empresa' })
      empresa = pedida
    } else if (empGrant.length > 0) {
      empresa = empGrant[0]
    } else {
      try {
        const es = $app.findRecordsByFilter('empresas', 'ativa=true', '', 1, 0)
        if (es.length > 0) empresa = es[0].id
      } catch (eE) {}
    }
    if (empresa === '') return e.json(422, { ok: false, erro: 'empresa não identificada' })
    var email = ''
    var nomeAutor = ''
    try {
      const ua = $app.findRecordById('users', e.auth.id)
      email = String(ua.get('email') || '')
      nomeAutor = String(ua.get('name') || '')
    } catch (eU) {}
    const ehFixture = email.toLowerCase().indexOf('fixture') >= 0
    const body = e.requestInfo().body || {}
    const n = Math.round(Number(body.minutos_segundo_alerta))
    const m = Math.round(Number(body.minutos_gestao))
    const campos = {}
    if (!(n >= 1 && n <= 1440)) campos.minutos_segundo_alerta = 'entre 1 e 1440 minutos'
    if (!(m >= 1 && m <= 2880)) campos.minutos_gestao = 'entre 1 e 2880 minutos'
    const dest = Array.isArray(body.destinatarios)
      ? body.destinatarios.map((x) => String(x || '')).filter((x) => x !== '')
      : []
    // só gente com grant ativo desta empresa (ou dono) pode receber
    for (const uid of dest) {
      var ok = false
      try {
        for (const g of $app.findRecordsByFilter(
          'access_grants',
          "user_id='" + uid.replace(/'/g, '') + "' && revoked_at=''",
          '',
          20,
          0,
        )) {
          if (
            String(g.get('empresa') || '') === empresa ||
            lerL(g.get('scope_accounts')).indexOf('*') >= 0
          )
            ok = true
        }
      } catch (eD) {}
      if (!ok) campos.destinatarios = 'pessoa fora desta empresa'
    }
    if (Object.keys(campos).length > 0)
      return e.json(422, { ok: false, erro: 'entrada inválida', campos: campos })

    var cfg = null
    try {
      const cs = $app.findRecordsByFilter(
        'aviso_escalonamento_config',
        "empresa='" + empresa.replace(/'/g, '') + "' && fixture=" + (ehFixture ? 'true' : 'false'),
        '',
        1,
        0,
      )
      if (cs.length > 0) cfg = cs[0]
    } catch (eC) {}
    const estavaAtivo = cfg ? cfg.get('ativo') === true : false
    if (!cfg) {
      cfg = new Record($app.findCollectionByNameOrId('aviso_escalonamento_config'))
      cfg.set('empresa', empresa)
      cfg.set('fixture', ehFixture)
    }
    const ativo = body.ativo === true
    cfg.set('ativo', ativo)
    cfg.set('minutos_segundo_alerta', n)
    cfg.set('minutos_gestao', m)
    cfg.set('destinatarios', dest.slice(0, 20))
    cfg.set('so_horario', body.so_horario !== false)
    if (ativo && !estavaAtivo) cfg.set('ligado_em', new Date().toISOString())
    cfg.set('atualizado_por', e.auth.id)
    cfg.set('atualizado_por_nome', nomeAutor.slice(0, 120))
    try {
      $app.save(cfg)
    } catch (eS) {
      return e.json(500, { ok: false, erro: 'não consegui salvar' })
    }
    try {
      const au = new Record($app.findCollectionByNameOrId('access_audit'))
      au.set('at', new Date().toISOString())
      au.set('acao', 'aviso_escalonamento')
      au.set('alvo', empresa)
      au.set('detalhe', { ativo: ativo, n: n, m: m, destinatarios: dest.length, por: e.auth.id })
      $app.save(au)
    } catch (eAu) {}
    return e.json(200, { ok: true, ativo: ativo, ligado_em: String(cfg.get('ligado_em') || '') })
  },
  $apis.requireAuth(),
)

routerAdd(
  'GET',
  '/backend/v1/gestao/sem-atendimento',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    function lerL(raw) {
      try {
        if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number')
          return JSON.parse(String.fromCharCode.apply(null, raw))
        if (typeof raw === 'string') return JSON.parse(raw)
        return raw || []
      } catch (err) {
        return []
      }
    }
    const hoje = new Date().toISOString().slice(0, 10)
    var acoes = []
    var papeis = []
    var ehDono = false
    var empGrant = []
    try {
      for (const g of $app.findRecordsByFilter(
        'access_grants',
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )) {
        const de = String(g.get('valid_from') || '')
        const ate = String(g.get('valid_until') || '')
        if (de !== '' && de.slice(0, 10) > hoje) continue
        if (ate !== '' && ate.slice(0, 10) < hoje) continue
        for (const a of lerL(g.get('actions'))) if (acoes.indexOf(a) < 0) acoes.push(a)
        papeis.push(String(g.get('role') || ''))
        if (lerL(g.get('scope_accounts')).indexOf('*') >= 0) ehDono = true
        const eg = String(g.get('empresa') || '')
        if (eg !== '' && empGrant.indexOf(eg) < 0) empGrant.push(eg)
      }
    } catch (eG) {}
    const gestao =
      ehDono ||
      papeis.indexOf('management') >= 0 ||
      papeis.indexOf('gestao') >= 0 ||
      acoes.indexOf('manage_access') >= 0 ||
      acoes.indexOf('manage_atendimento') >= 0 ||
      acoes.indexOf('manage_leads') >= 0
    if (!gestao) return e.json(403, { ok: false, erro: 'só a gestão' })
    var empresa = ''
    var pedida = ''
    try {
      pedida = String(e.request.header.get('X-Empresa') || '')
    } catch (eH) {}
    if (pedida !== '') {
      if (!ehDono && empGrant.indexOf(pedida) < 0)
        return e.json(403, { ok: false, erro: 'sem acesso a esta empresa' })
      empresa = pedida
    } else if (empGrant.length > 0) {
      empresa = empGrant[0]
    } else {
      try {
        const es = $app.findRecordsByFilter('empresas', 'ativa=true', '', 1, 0)
        if (es.length > 0) empresa = es[0].id
      } catch (eE) {}
    }
    var email = ''
    try {
      email = String($app.findRecordById('users', e.auth.id).get('email') || '')
    } catch (eU) {}
    const ehFixture = email.toLowerCase().indexOf('fixture') >= 0
    const itens = []
    if (empresa !== '') {
      try {
        for (const r of $app.findRecordsByFilter(
          'aviso_escalonamentos',
          "empresa='" +
            empresa.replace(/'/g, '') +
            "' && fixture=" +
            (ehFixture ? 'true' : 'false') +
            " && etapa='gestao' && resolvido=false",
          '',
          300,
          0,
        )) {
          itens.push({
            id: r.id,
            lead: String(r.get('lead') || ''),
            cliente_nome: String(r.get('cliente_nome') || ''),
            cliente_telefone: String(r.get('cliente_telefone') || ''),
            vendedor_nome: String(r.get('vendedor_nome') || ''),
            inicio: String(r.get('inicio') || ''),
            segundo_alerta_em: String(r.get('segundo_alerta_em') || ''),
            gestao_em: String(r.get('gestao_em') || ''),
            gestao_estado: String(r.get('gestao_estado') || ''),
          })
        }
      } catch (eL) {}
    }
    itens.sort(function (a, b) {
      return a.inicio < b.inicio ? -1 : 1
    })
    return e.json(200, { ok: true, total: itens.length, itens: itens })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/gestao/sem-atendimento/{id}/resolver',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false, erro: 'autenticação obrigatória' })
    function lerL(raw) {
      try {
        if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number')
          return JSON.parse(String.fromCharCode.apply(null, raw))
        if (typeof raw === 'string') return JSON.parse(raw)
        return raw || []
      } catch (err) {
        return []
      }
    }
    const hoje = new Date().toISOString().slice(0, 10)
    var acoes = []
    var papeis = []
    var ehDono = false
    var empGrant = []
    try {
      for (const g of $app.findRecordsByFilter(
        'access_grants',
        "user_id='" + e.auth.id + "' && revoked_at=''",
        '',
        60,
        0,
      )) {
        const de = String(g.get('valid_from') || '')
        const ate = String(g.get('valid_until') || '')
        if (de !== '' && de.slice(0, 10) > hoje) continue
        if (ate !== '' && ate.slice(0, 10) < hoje) continue
        for (const a of lerL(g.get('actions'))) if (acoes.indexOf(a) < 0) acoes.push(a)
        papeis.push(String(g.get('role') || ''))
        if (lerL(g.get('scope_accounts')).indexOf('*') >= 0) ehDono = true
        const eg = String(g.get('empresa') || '')
        if (eg !== '' && empGrant.indexOf(eg) < 0) empGrant.push(eg)
      }
    } catch (eG) {}
    const gestao =
      ehDono ||
      papeis.indexOf('management') >= 0 ||
      papeis.indexOf('gestao') >= 0 ||
      acoes.indexOf('manage_access') >= 0 ||
      acoes.indexOf('manage_atendimento') >= 0 ||
      acoes.indexOf('manage_leads') >= 0
    if (!gestao) return e.json(403, { ok: false, erro: 'só a gestão' })
    var email = ''
    try {
      email = String($app.findRecordById('users', e.auth.id).get('email') || '')
    } catch (eU) {}
    const ehFixture = email.toLowerCase().indexOf('fixture') >= 0
    var r = null
    try {
      r = $app.findRecordById('aviso_escalonamentos', e.request.pathValue('id'))
    } catch (eF) {}
    if (!r || (r.get('fixture') === true) !== ehFixture)
      return e.json(404, { ok: false, erro: 'não encontrado' })
    const emp = String(r.get('empresa') || '')
    if (!ehDono && empGrant.indexOf(emp) < 0)
      return e.json(404, { ok: false, erro: 'não encontrado' })
    r.set('resolvido', true)
    r.set('resolvido_em', new Date().toISOString())
    r.set('resolvido_por', e.auth.id)
    try {
      $app.save(r)
    } catch (eS) {
      return e.json(500, { ok: false, erro: 'não consegui salvar' })
    }
    return e.json(200, { ok: true, id: r.id })
  },
  $apis.requireAuth(),
)
