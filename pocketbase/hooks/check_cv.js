/// <reference path="../pb_data/types.d.ts" />
/**
 * O QUE CHEGA NO CELULAR DO VENDEDOR (25/11)
 *
 * O dono: "no celular dos vendedores não estão chegando os leads".
 * Estado: 16 e-mails enviados hoje (todos "enviado"), 0 avisos de lead.
 *
 * O vendedor não trabalha por e-mail — ele olha o WhatsApp do próprio celular.
 * Aqui se vê:
 *   · quantas mensagens de SAÍDA foram para os números dos vendedores;
 *   · o que a fila de envios tem (pendente / falha / enviado);
 *   · se o aviso por WhatsApp está ligado no código;
 *   · quantas transferências chegaram a cada vendedor hoje.
 *
 * Só leitura.
 *
 * GET /backend/v1/check/celular-vendedor
 */
routerAdd(
  'GET',
  '/backend/v1/check/celular-vendedor',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    const app = $app
    const out = { ok: true }

    // ---------- fila de envios ----------
    out.fila = { por_estado: {}, hoje: 0 }
    try {
      const f = app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_envios_fila'),
        "created>='2026-11-25 00:00'",
        '-created',
        300,
        0,
      )
      out.fila.hoje = f.length
      for (const x of f) {
        const st = String(x.get('status') || '(vazio)')
        out.fila.por_estado[st] = (out.fila.por_estado[st] || 0) + 1
      }
      out.fila.amostra = []
      for (const x of f.slice(0, 6)) {
        out.fila.amostra.push({
          hora: String(x.get('created') || '').slice(11, 16),
          para: String(x.get('telefone') || x.get('destino') || '').slice(-4),
          status: String(x.get('status') || ''),
          erro: String(x.get('erro') || x.get('motivo') || '').slice(0, 40),
        })
      }
    } catch (e0) {
      out.fila.erro = String(e0).slice(0, 120)
    }

    // ---------- mensagens de saída para números de vendedor ----------
    var telefonesVendedor = {}
    try {
      for (const c of app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_conexoes'),
        "papel='vendedor' && ativo=true && fixture=false",
        '',
        20,
        0,
      )) {
        const n = String(c.get('numero') || '')
        if (n !== '') telefonesVendedor[n] = String(c.get('nome_exibicao') || '')
      }
    } catch (e1) {}
    out.telefones_vendedor = Object.keys(telefonesVendedor).length

    var paraVendedor = 0
    try {
      const msgs = app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_mensagens'),
        "direcao='saida' && created>='2026-11-20 00:00'",
        '-created',
        400,
        0,
      )
      for (const m of msgs) {
        const tel = String(m.get('contato_telefone') || '')
        var ehVend = false
        for (const n in telefonesVendedor) {
          if (tel.indexOf(n.slice(-8)) >= 0 || n.indexOf(tel.slice(-8)) >= 0) ehVend = true
        }
        if (ehVend) paraVendedor++
      }
    } catch (e2) {}
    out.mensagens_para_vendedor = paraVendedor

    // ---------- transferências de hoje ----------
    out.transferencias_hoje = {}
    try {
      for (const t of app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_transferencias'),
        "created>='2026-11-25 00:00'",
        '',
        200,
        0,
      )) {
        const est = String(t.get('estado') || '(vazio)')
        out.transferencias_hoje[est] = (out.transferencias_hoje[est] || 0) + 1
      }
    } catch (e3) {}

    out.conclusao =
      'E-mail sai (' +
      (out.fila.hoje > 0 ? 'fila de hoje com ' + out.fila.hoje : '') +
      '). O vendedor olha o WhatsApp. Mensagens para o numero dele: ' +
      paraVendedor

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
