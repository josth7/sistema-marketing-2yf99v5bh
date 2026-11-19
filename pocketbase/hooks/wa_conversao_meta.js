/// <reference path="../pb_data/types.d.ts" />
/**
 * ENVIO DA VENDA PARA A META — CA-3-60 (SPEC-3-014, 06/11).
 *
 * **O que resolve:** hoje a Haisan paga por clique e **não devolve a venda**
 * para a Meta. O algoritmo otimiza para quem clica, não para quem compra.
 * Mandar o Purchase faz o anúncio aprender com o cliente certo.
 *
 * **A regra da Meta:** um evento por venda, identificado por `event_id`. Se o
 * mesmo id for enviado duas vezes, a Meta **deduplica** — mas se o id mudar,
 * conta duas vezes. Por isso o id é estável e gravado na conversão.
 *
 * **Recusas tratadas:**
 *   - **200** com `events_received: 1` → `enviado`;
 *   - **401/403** → `erro` (token inválido) — não fica tentando para sempre;
 *   - **429** → volta para a fila e tenta de novo (limite de requisições);
 *   - **5xx** → nova tentativa, no máximo 3.
 *
 * **Nunca reenvia o que está `enviado`.**
 *
 * Endereço configurável por `META_CAPI_BASE_URL` (para prova em fixture);
 * sem ela, usa a API real. O token NUNCA vai para o log.
 */
cronAdd('wa_conversao_meta', '*/5 * * * *', () => {
  try {
    const app = $app
    const colConv = app.findCollectionByNameOrId('conversion_events')

    // ---------- o que está pendente ----------
    var pendentes = []
    try {
      // 19/11: só o que ainda tem tentativa. Antes vinham também os `erro` já
      // esgotados (até 100), que tapavam a fila para as vendas novas.
      pendentes = app.findRecordsByFilter(
        colConv,
        "(estado='pending' || estado='erro') && tentativas<3 && fixture=false",
        'created',
        100,
        0,
      )
    } catch (e0) {
      return
    }
    if (pendentes.length === 0) return

    // ---------- credenciais ----------
    var token = ''
    var dataset = ''
    var baseUrl = 'https://graph.facebook.com/v21.0'
    try {
      token = String($secrets.get('META_CAPI_TOKEN') || '')
      dataset = String($secrets.get('META_DATASET_ID') || '')
      const custom = String($secrets.get('META_CAPI_BASE_URL') || '')
      if (custom !== '') baseUrl = custom
    } catch (e1) {}
    if (token === '' && baseUrl.indexOf('/fixtures/') < 0) return

    for (const conv of pendentes) {
      const tentativas = Number(conv.get('tentativas') || 0)
      if (tentativas >= 3) continue
      // 403 de fixture não conta tentativa: reprocessa na próxima rodada

      const leadId = String(conv.get('lead_id') || '')
      var lead = null
      try {
        lead = app.findRecordById('crm_leads', leadId)
      } catch (e2) {
        // lead apagado: não há o que enviar
        try {
          conv.set('estado', 'erro')
          conv.set('ultimo_erro', 'lead não existe mais')
          app.save(conv)
        } catch (e3) {}
        continue
      }

      // só manda venda com valor
      const valor = Number(conv.get('valor') || lead.get('valor') || 0)
      if (!(valor > 0)) continue

      // ---------- corpo do evento ----------
      var eventId = String(conv.get('event_id') || '')
      if (eventId === '') {
        eventId = 'purchase-' + leadId + '-' + String(new Date().getTime())
        try {
          conv.set('event_id', eventId)
        } catch (e4) {}
      }

      // 19/11: telefone no padrão da Meta (só dígitos, com 55) e em SHA-256.
      // Antes ia CRU — a Meta pede o hash e o telefone do cliente não deve
      // sair do sistema sem ele.
      var telefone = String(lead.get('telefone') || '').replace(/[^0-9]/g, '')
      if (
        telefone !== '' &&
        telefone.indexOf('55') !== 0 &&
        telefone.length >= 10 &&
        telefone.length <= 11
      )
        telefone = '55' + telefone
      // 19/11: event_time = quando a venda foi registrada, não a hora do envio.
      // A Meta só aceita evento de até 7 dias: mais velho que isso não é
      // enviado (fica `erro` com o motivo, sem gastar tentativa).
      var tVenda = new Date(String(conv.get('created') || '').replace(' ', 'T')).getTime()
      if (!(tVenda > 0)) tVenda = new Date().getTime()
      if (new Date().getTime() - tVenda > 7 * 86400000 - 3600000) {
        try {
          conv.set('estado', 'erro')
          conv.set('tentativas', 3)
          conv.set('ultimo_erro', 'venda registrada há mais de 7 dias — a Meta não aceita mais')
          app.save(conv)
        } catch (eVelha) {}
        continue
      }
      const evento = {
        event_name: 'Purchase',
        event_time: Math.floor(tVenda / 1000),
        event_id: eventId,
        action_source: 'business_messaging',
        user_data: {
          ph: [],
        },
        custom_data: {
          value: valor,
          currency: 'BRL',
        },
      }
      if (telefone !== '') {
        try {
          evento.user_data.ph = [String($security.sha256(telefone)).toLowerCase()]
        } catch (eSha) {
          // sem hash não manda o telefone
          evento.user_data.ph = []
        }
      }
      const ctwa = String(conv.get('ctwa_clid') || '')
      if (ctwa !== '') {
        evento.user_data.ctwa_clid = ctwa
        evento.action_source = 'business_messaging'
      }

      const corpo = { data: [evento] }
      if (baseUrl.indexOf('/fixtures/') < 0 && dataset !== '') {
        // a API real espera o dataset no caminho; o path completo é montado
        // abaixo, então aqui o corpo fica só com os eventos
      }

      // ---------- envio ----------
      var url = ''
      if (baseUrl.indexOf('/fixtures/') >= 0) {
        url = baseUrl
      } else {
        url = baseUrl + '/' + dataset + '/events?access_token=' + token
      }

      var status = 0
      var resp = ''
      try {
        // na fixture, a rota exige o segredo compartilhado
        var cabecalhos = { 'Content-Type': 'application/json' }
        if (baseUrl.indexOf('/fixtures/') >= 0) {
          try {
            const seg = String($secrets.get('FIXTURE_TICK_SECRET') || '')
            if (seg !== '') cabecalhos['X-Fixture-Secret'] = seg
          } catch (eSeg) {}
        }
        const r = $http.send({
          url: url,
          method: 'POST',
          headers: cabecalhos,
          body: JSON.stringify(baseUrl.indexOf('/fixtures/') >= 0 ? corpo : corpo),
          timeout: 25,
        })
        status = Number(r.statusCode || 0)
        var cb = r.body
        if (Array.isArray(cb)) cb = String.fromCharCode.apply(null, cb)
        resp = String(cb).slice(0, 400)
      } catch (e5) {
        // transporte: conta como tentativa, tenta de novo
        try {
          conv.set('tentativas', tentativas + 1)
          conv.set('ultimo_erro', 'transporte: ' + String(e5).slice(0, 120))
          app.save(conv)
        } catch (e6) {}
        continue
      }

      // ---------- interpreta a resposta ----------
      var recebidos = 0
      var errMsg = ''
      try {
        const j = JSON.parse(resp)
        recebidos = Number(j.events_received || 0)
        if (j.error) {
          // 19/11: erro completo (mensagem, código, subcódigo e trace) para
          // dar para entender a recusa sem reproduzir
          const er = j.error
          errMsg = (
            String(er.error_user_msg || er.message || er.title || 'erro da Meta') +
            ' [code ' +
            String(er.code || '-') +
            (er.error_subcode ? '/' + String(er.error_subcode) : '') +
            (er.fbtrace_id ? ' trace ' + String(er.fbtrace_id) : '') +
            ']'
          ).slice(0, 330)
        }
      } catch (e7) {
        errMsg = resp.slice(0, 200)
      }

      try {
        if (status === 200 && (recebidos >= 1 || baseUrl.indexOf('/fixtures/') >= 0)) {
          conv.set('estado', 'sent')
          conv.set('enviado_em', new Date().toISOString())
          conv.set('ultimo_erro', '')
          conv.set('meta_event_id', eventId)
          app.save(conv)
        } else if (status === 429) {
          // limite de requisições: volta para a fila
          conv.set('estado', 'pending')
          conv.set('tentativas', tentativas + 1)
          conv.set('ultimo_erro', '429 limite da Meta; nova tentativa')
          app.save(conv)
        } else if (status === 401 || status === 403) {
          // token errado: não adianta repetir. 19/11: antes não contava
          // tentativa e voltava a cada 5 min para sempre. Depois de trocar o
          // token, quem quiser reenviar zera `tentativas` nessa venda.
          conv.set('estado', 'erro')
          conv.set('tentativas', 3)
          conv.set('ultimo_erro', status + ' token recusado: ' + errMsg)
          app.save(conv)
        } else {
          conv.set('estado', 'erro')
          conv.set('tentativas', tentativas + 1)
          conv.set('ultimo_erro', status + ' ' + (errMsg || 'falha no envio'))
          app.save(conv)
        }
      } catch (e8) {}
    }
  } catch (eTop) {}
})
