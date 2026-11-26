/// <reference path="../pb_data/types.d.ts" />
/**
 * DIAGNÓSTICO TEMPORÁRIO (consultor, 26/11) — "conversas fora da ordem cronológica"
 * Só leitura. Roda de 2 em 2 minutos entre 14:00Z e 15:20Z de 26/11 e para sozinho.
 * Escreve no log com o prefixo `diag_ordem`. Será removido depois de lido.
 */
cronAdd('diag_ordem_2611', '*/2 14-15 26 11 *', () => {
  const fim = Date.parse('2026-11-26T15:20:00Z')
  if (Date.now() > fim) return
  const app = $app
  const ms = function (v) {
    const s = String(v || '').trim()
    if (s === '') return 0
    const t = Date.parse(s.replace(' ', 'T'))
    return isNaN(t) ? 0 : t
  }
  const log = function (o) {
    try {
      console.log('diag_ordem ' + JSON.stringify(o))
    } catch (eL) {}
  }
  try {
    const colMsg = app.findCollectionByNameOrId('whatsapp_mensagens')
    const colConv = app.findCollectionByNameOrId('whatsapp_conversas')
    var msgs = []
    try {
      msgs = app.findRecordsByFilter(
        colMsg,
        "fixture=false && created>='2026-11-25 00:00:00'",
        'created',
        6000,
        0,
      )
    } catch (e0) {}
    const r = { total: msgs.length, vazia: 0, em1970: 0, longe10min: 0, porHora: {}, exLonge: [] }
    const clientes = {}
    for (const m of msgs) {
      const cr = ms(m.get('created'))
      const en = ms(m.get('enviada_em'))
      const h = String(m.get('created') || '').slice(5, 13)
      if (!r.porHora[h]) r.porHora[h] = { n: 0, longe: 0, vazia: 0, em1970: 0 }
      r.porHora[h].n++
      if (en === 0) {
        r.vazia++
        r.porHora[h].vazia++
      } else if (en < Date.parse('2001-01-01T00:00:00Z')) {
        r.em1970++
        r.porHora[h].em1970++
      } else if (Math.abs(en - cr) > 10 * 60 * 1000) {
        r.longe10min++
        r.porHora[h].longe++
        if (r.exLonge.length < 6)
          r.exLonge.push({
            id: m.id,
            created: String(m.get('created')),
            enviada_em: String(m.get('enviada_em')),
            direcao: String(m.get('direcao') || ''),
            autor: String(m.get('autor') || ''),
          })
      }
      const tel8 = String(m.get('contato_telefone') || '')
        .replace(/\D/g, '')
        .slice(-8)
      const cx = String(m.get('conexao') || '')
      if (tel8.length === 8 && cx !== '') {
        const k = cx + '|' + tel8
        if (!clientes[k] || en > clientes[k]) clientes[k] = en
      }
    }
    log({ parte: 'mensagens', r: r })
    const c = { clientes: 0, semConversa: 0, ok: 0, atras: 0, frente: 0, vazia: 0, ex: [] }
    for (const k in clientes) {
      c.clientes++
      const cx = k.split('|')[0]
      const tel8 = k.split('|')[1]
      var convs = []
      try {
        convs = app.findRecordsByFilter(
          colConv,
          "fixture=false && conexao='" + cx + "' && contato_telefone~'" + tel8 + "'",
          '',
          5,
          0,
        )
      } catch (e1) {}
      if (convs.length === 0) {
        c.semConversa++
        continue
      }
      for (const cv of convs) {
        const u = ms(cv.get('ultima_mensagem_em'))
        const maisNova = clientes[k]
        if (u === 0) c.vazia++
        else if (maisNova - u > 60 * 1000) {
          c.atras++
          if (c.ex.length < 8)
            c.ex.push({
              conversa: cv.id,
              ultima_mensagem_em: String(cv.get('ultima_mensagem_em')),
              msg_mais_nova: new Date(maisNova).toISOString(),
            })
        } else if (u - maisNova > 10 * 60 * 1000) c.frente++
        else c.ok++
      }
    }
    log({ parte: 'conversas', c: c })
  } catch (eG) {
    log({ erro: String(eG) })
  }
})
