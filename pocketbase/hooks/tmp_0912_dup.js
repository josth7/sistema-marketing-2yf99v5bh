/// <reference path="../pb_data/types.d.ts" />
/**
 * DIAGNÓSTICO SÓ DE LEITURA — lead duplicado (consultor, 09/12/2026).
 * Relato da Anézia (09/12): aviso de lead novo em duplicidade; a cada resposta
 * ao robô parece nascer um lead novo. Este cron NÃO grava nada nem envia nada:
 * só lê e escreve no log (telefone mascarado, só os 4 últimos dígitos).
 * Roda uma vez por carga do servidor (marca em $app.store()). Vira stub depois.
 */
cronAdd('tmp_0912_dup', '* * * * *', () => {
  const MARCA = 'tmp_0912_dup_v2'
  try {
    const st = $app.store()
    if (st.has(MARCA)) return
    st.set(MARCA, true)
  } catch (eSt) {}
  // warn: para achar no log filtrando nível >= 4 (o log tem milhares de linhas/min)
  const L = (s) => console.warn('DUP0912 ' + s)
  try {
    const agora = Date.now()
    const isoD = (ms) => new Date(ms).toISOString().replace('T', ' ').slice(0, 19)
    const mask = (t) => {
      const d = String(t || '')
      const so = d.replace(/\D/g, '')
      return (
        'len' +
        d.length +
        (d !== so ? '(fmt:' + d.replace(/\d/g, 'd').slice(0, 24) + ')' : '') +
        '*' +
        so.slice(-4)
      )
    }
    const leads = $app.findRecordsByFilter('crm_leads', 'fixture=false', '-created', 8000, 0)
    L('leads reais = ' + leads.length)
    // por dia (últimos 10 dias) e origem
    const porDia = {}
    for (const l of leads) {
      const c = String(l.get('created') || '')
      if (c === '') continue
      if (agora - new Date(c.replace(' ', 'T')).getTime() > 10 * 86400000) continue
      const k = c.slice(0, 10) + ' ' + String(l.get('origem') || '-')
      porDia[k] = (porDia[k] || 0) + 1
    }
    L('criados por dia/origem: ' + JSON.stringify(porDia))
    // agrupa pelos 8 últimos dígitos
    const grupos = {}
    for (const l of leads) {
      const so = String(l.get('telefone') || '').replace(/\D/g, '')
      if (so.length < 8) continue
      const k = so.slice(-8)
      if (!grupos[k]) grupos[k] = []
      grupos[k].push(l)
    }
    var nG = 0
    var extra = 0
    var nG30 = 0
    var nG7 = 0
    const recentes = []
    for (const k in grupos) {
      const g = grupos[k]
      if (g.length < 2) continue
      nG++
      extra += g.length - 1
      var maisNovo = 0
      var n30 = 0
      for (const l of g) {
        const t = new Date(String(l.get('created') || '').replace(' ', 'T')).getTime()
        if (t > maisNovo) maisNovo = t
        if (agora - t < 30 * 86400000) n30++
      }
      if (n30 >= 2) nG30++
      if (agora - maisNovo < 7 * 86400000) {
        nG7++
        recentes.push({ k: k, t: maisNovo, g: g })
      }
    }
    L(
      'grupos com 2+ leads (mesmos 8 ultimos digitos) = ' +
        nG +
        ', leads a mais = ' +
        extra +
        ', grupos com 2+ criados em 30d = ' +
        nG30 +
        ', grupos com lead novo em 7d = ' +
        nG7,
    )
    recentes.sort((a, b) => b.t - a.t)
    var mostrados = 0
    for (const r of recentes) {
      if (mostrados >= 12) break
      mostrados++
      const partes = []
      for (const l of r.g) {
        partes.push(
          l.id +
            '|' +
            String(l.get('created') || '').slice(0, 16) +
            '|' +
            String(l.get('origem') || '') +
            '|' +
            String(l.get('status') || '') +
            '|dono:' +
            (String(l.get('owner_id') || '') !== '' ? 's' : 'n') +
            '|emp:' +
            String(l.get('empresa') || '').slice(0, 5) +
            '|cx:' +
            String(l.get('entrada_whatsapp') || '').slice(-5) +
            '|' +
            mask(l.get('telefone')),
        )
      }
      L('G*' + r.k.slice(-4) + ' n=' + r.g.length + ' :: ' + partes.join(' ;; '))
      // mensagens e conversas desse contato
      try {
        const ms = $app.findRecordsByFilter(
          'whatsapp_mensagens',
          'contato_telefone~{:k} && created>={:d}',
          '',
          300,
          0,
          { k: r.k, d: isoD(agora - 10 * 86400000) },
        )
        const formas = {}
        const ls = {}
        var comLid = 0
        var ent = 0
        for (const m of ms) {
          formas[mask(m.get('contato_telefone'))] =
            (formas[mask(m.get('contato_telefone'))] || 0) + 1
          const lk = String(m.get('lead') || '-')
          ls[lk] = (ls[lk] || 0) + 1
          if (String(m.get('contato_lid') || '') !== '') comLid++
          if (String(m.get('direcao')) === 'entrada') ent++
        }
        L(
          '  msgs10d=' +
            ms.length +
            ' entrada=' +
            ent +
            ' comLid=' +
            comLid +
            ' formas=' +
            JSON.stringify(formas) +
            ' leads=' +
            JSON.stringify(ls),
        )
        const cvs = $app.findRecordsByFilter(
          'whatsapp_conversas',
          'contato_telefone~{:k}',
          '',
          20,
          0,
          { k: r.k },
        )
        const cp = []
        for (const c of cvs) {
          cp.push(
            String(c.get('conexao') || '').slice(-5) +
              '>' +
              String(c.get('lead') || '-') +
              '/' +
              String(c.get('estado') || '') +
              '/' +
              mask(c.get('contato_telefone')) +
              '/lid:' +
              (String(c.get('contato_lid') || '') !== '' ? 's' : 'n'),
          )
        }
        L('  conversas: ' + cp.join(' | '))
      } catch (eM) {
        L('  erro msgs ' + String(eM).slice(0, 120))
      }
    }
    // avisos ao vendedor (7 dias)
    try {
      const envs = $app.findRecordsByFilter(
        'whatsapp_envios',
        "motivo='aviso_vendedor' && created>={:d}",
        '',
        3000,
        0,
        { d: isoD(agora - 7 * 86400000) },
      )
      const porPref = {}
      const porLead = {}
      for (const v of envs) {
        const pref = String(v.get('dedupe_key') || '').split('|')[0]
        porPref[pref] = (porPref[pref] || 0) + 1
        if (pref === 'aviso_vend_central') {
          const lid = String(v.get('lead') || '')
          porLead[lid] = true
        }
      }
      // quantos clientes (8 dígitos) tiveram 2+ avisos de lead novo
      const porTel = {}
      for (const lid in porLead) {
        try {
          const ld = $app.findRecordById('crm_leads', lid)
          const so = String(ld.get('telefone') || '')
            .replace(/\D/g, '')
            .slice(-8)
          porTel[so] = (porTel[so] || 0) + 1
        } catch (eL) {}
      }
      var cliDup = 0
      var avDup = 0
      for (const k in porTel) {
        if (porTel[k] > 1) {
          cliDup++
          avDup += porTel[k] - 1
        }
      }
      L(
        'avisos 7d por tipo: ' +
          JSON.stringify(porPref) +
          ' | clientes com 2+ avisos de lead novo = ' +
          cliDup +
          ' (avisos a mais = ' +
          avDup +
          ')',
      )
    } catch (eE) {
      L('erro envios ' + String(eE).slice(0, 120))
    }
    // transferências 7 dias
    try {
      const trs = $app.findRecordsByFilter(
        'whatsapp_transferencias',
        'created>={:d}',
        '',
        3000,
        0,
        { d: isoD(agora - 7 * 86400000) },
      )
      const porEst = {}
      for (const t of trs) {
        const k =
          String(t.get('estado') || '') +
          '/' +
          String(t.get('regra') || '') +
          '/' +
          String(t.get('origem_pedido') || '')
        porEst[k] = (porEst[k] || 0) + 1
      }
      L('transferencias 7d: ' + JSON.stringify(porEst))
    } catch (eT) {
      L('erro transf ' + String(eT).slice(0, 120))
    }
    L('fim')
  } catch (e) {
    L('ERRO ' + String(e).slice(0, 200))
  }
})
