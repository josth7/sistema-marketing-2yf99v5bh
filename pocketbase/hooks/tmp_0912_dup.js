/// <reference path="../pb_data/types.d.ts" />
/**
 * DIAGNÓSTICO SÓ DE LEITURA — aviso de lead em duplicidade (consultor, 09/12/2026).
 * Relato da Anézia (09/12): aviso de lead novo em duplicidade; a cada resposta
 * ao robô parece nascer um lead novo. Este cron NÃO grava nada nem envia nada:
 * só lê e escreve no log (telefone mascarado). Roda uma vez por carga do
 * servidor (marca em $app.store()). Vira stub depois.
 */
cronAdd('tmp_0912_dup', '* * * * *', () => {
  const MARCA = 'tmp_0912_dup_v3'
  try {
    const st = $app.store()
    if (st.has(MARCA)) return
    st.set(MARCA, true)
  } catch (eSt) {}
  const L = (s) => console.warn('DUP0912 ' + s)
  try {
    const agora = Date.now()
    const isoD = (ms) => new Date(ms).toISOString().replace('T', ' ').slice(0, 19)
    const hm = (v) => String(v || '').slice(5, 16)
    // ---------- 1. centrais reais e o modelo do aviso ----------
    const cens = $app.findRecordsByFilter(
      'whatsapp_conexoes',
      "papel='central' && ativo=true && fixture=false",
      '',
      10,
      0,
    )
    for (const c of cens) {
      const mod = String(c.get('modelo_aviso_vendedor') || '')
      L('central ' + c.id + ' emp=' + String(c.get('empresa') || '') + ' modelo_aviso=' + mod)
      if (mod === '') continue
      try {
        const n = String(c.get('nome_segredo_chave') || '')
        const chave = n !== '' ? String($secrets.get(n) || '') : ''
        const r1 = $http.send({
          url:
            'https://api.d-api.cloud/api/v1/connections/cloud-api/' +
            encodeURIComponent(String(c.get('session_id') || '')) +
            '/templates',
          method: 'GET',
          headers: { Authorization: chave, Accept: 'application/json' },
          timeout: 25,
        })
        var b = r1.body
        if (Array.isArray(b)) b = String.fromCharCode.apply(null, b)
        var lista = []
        try {
          const j = JSON.parse(String(b || ''))
          lista = j.data || j.templates || j
          if (!Array.isArray(lista)) lista = []
        } catch (eP) {}
        for (const t of lista) {
          if (String(t.name) !== mod) continue
          var corpo = String(t.body || '')
          try {
            for (const cc of t.components || [])
              if (String(cc.type || '').toUpperCase() === 'BODY') corpo = String(cc.text || '')
          } catch (eC) {}
          L(
            '  texto do modelo ' +
              mod +
              ' [' +
              String(t.status || '') +
              ']: ' +
              corpo.replace(/\s+/g, ' ').slice(0, 400),
          )
        }
      } catch (eT) {
        L('  erro modelos ' + String(eT).slice(0, 100))
      }
    }
    // ---------- 2. avisos ao vendedor nas últimas 48h, por lead ----------
    const envs = $app.findRecordsByFilter(
      'whatsapp_envios',
      "motivo='aviso_vendedor' && fixture=false && created>={:d}",
      '',
      3000,
      0,
      { d: isoD(agora - 48 * 3600000) },
    )
    const porLead = {}
    const porTipo = {}
    for (const v of envs) {
      const lid = String(v.get('lead') || '')
      const pref = String(v.get('dedupe_key') || '').split('|')[0]
      const k2 = pref + '/' + String(v.get('estado') || '') + '/' + String(v.get('modo') || '')
      porTipo[k2] = (porTipo[k2] || 0) + 1
      if (!porLead[lid]) porLead[lid] = []
      porLead[lid].push(v)
    }
    L('avisos 48h = ' + envs.length + ' por tipo/estado/modo: ' + JSON.stringify(porTipo))
    var leadsMulti = 0
    var avisosModeloMulti = 0
    const multi = []
    for (const lid in porLead) {
      // quantos sairam como MODELO (é o que o vendedor vê como "lead novo")
      var nMod = 0
      for (const v of porLead[lid])
        if (String(v.get('modo')) === 'modelo' && String(v.get('estado')) === 'enviado') nMod++
      if (porLead[lid].length >= 2) {
        leadsMulti++
        if (nMod >= 2) avisosModeloMulti++
        multi.push({ lid: lid, n: porLead[lid].length, nMod: nMod })
      }
    }
    L(
      'leads com 2+ avisos em 48h = ' +
        leadsMulti +
        ' | leads com 2+ avisos saidos como MODELO = ' +
        avisosModeloMulti,
    )
    multi.sort((a, b) => b.n - a.n)
    var mostr = 0
    for (const m of multi) {
      if (mostr >= 10) break
      mostr++
      var ld = null
      try {
        ld = $app.findRecordById('crm_leads', m.lid)
      } catch (eL) {}
      const tel = ld ? String(ld.get('telefone') || '').replace(/\D/g, '') : ''
      const lin = []
      const vs = porLead[m.lid]
        .slice()
        .sort((a, b) => String(a.get('created')).localeCompare(String(b.get('created'))))
      for (const v of vs) {
        lin.push(
          hm(v.get('created')) +
            ' ' +
            String(v.get('dedupe_key') || '').split('|')[0] +
            '/' +
            String(v.get('estado') || '') +
            '/' +
            String(v.get('modo') || '') +
            '/dest*' +
            String(v.get('destino_telefone') || '').slice(-4),
        )
      }
      L(
        'LEAD ' +
          m.lid +
          ' tel*' +
          tel.slice(-4) +
          ' criado ' +
          (ld ? hm(ld.get('created')) : '?') +
          ' origem=' +
          (ld ? String(ld.get('origem') || '') : '?') +
          ' dono=' +
          (ld && String(ld.get('owner_id') || '') !== '' ? 's' : 'n') +
          ' :: ' +
          lin.join(' ; '),
      )
      // conversas e mensagens do cliente nas 48h (só horários e autor)
      if (tel.length >= 8) {
        try {
          const cvs = $app.findRecordsByFilter(
            'whatsapp_conversas',
            'contato_telefone~{:k}',
            '',
            10,
            0,
            { k: tel.slice(-8) },
          )
          const cp = []
          for (const c of cvs)
            cp.push(
              String(c.get('conexao') || '').slice(-5) +
                '/' +
                String(c.get('estado') || '') +
                '/lead=' +
                (String(c.get('lead') || '') === m.lid ? 'mesmo' : String(c.get('lead') || '-')),
            )
          L('  conversas: ' + cp.join(' | '))
          const ms = $app.findRecordsByFilter(
            'whatsapp_mensagens',
            'contato_telefone~{:k} && created>={:d}',
            '',
            200,
            0,
            { k: tel.slice(-8), d: isoD(agora - 48 * 3600000) },
          )
          const ml = []
          const ord = ms
            .slice()
            .sort((a, b) => String(a.get('created')).localeCompare(String(b.get('created'))))
          for (const x of ord)
            ml.push(
              hm(x.get('created')).slice(6) +
                (String(x.get('direcao')) === 'entrada'
                  ? 'C'
                  : String(x.get('autor') || 's').slice(0, 3)) +
                '@' +
                String(x.get('conexao') || '').slice(-3),
            )
          L('  msgs: ' + ml.join(' ').slice(0, 900))
        } catch (eM) {
          L('  erro ' + String(eM).slice(0, 100))
        }
      }
      // transferências do lead
      try {
        const trs = $app.findRecordsByFilter('whatsapp_transferencias', 'lead={:l}', '', 20, 0, {
          l: m.lid,
        })
        const tl = []
        for (const t of trs)
          tl.push(
            hm(t.get('created')) +
              ' ' +
              String(t.get('estado') || '') +
              '/' +
              String(t.get('origem_pedido') || '') +
              '/' +
              String(t.get('regra') || ''),
          )
        L('  transferencias: ' + tl.join(' ; '))
      } catch (eTr) {}
    }
    L('fim')
  } catch (e) {
    L('ERRO ' + String(e).slice(0, 200))
  }
})
