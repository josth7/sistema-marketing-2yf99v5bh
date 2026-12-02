/// <reference path="../pb_data/types.d.ts" />
/**
 * tmp_0212_diag — diagnóstico TEMPORÁRIO de 02/12/2026 (consultor), só leitura.
 * Por que o aviso ao vendedor não chega sem o "oi": lista os números, os modelos
 * aprovados na central e os envios das últimas 48h. Não grava nada.
 * Depois da leitura vira stub (apagar o arquivo não desimplanta o hook).
 */
cronAdd('tmp_0212_diag', '* * * * *', () => {
  const L = (s) => console.log('DIAG0212 ' + s)
  const dig = (x) => String(x || '').replace(/\D/g, '')
  try {
    const cxs = $app.findRecordsByFilter('whatsapp_conexoes', 'fixture=false', '', 50, 0)
    for (const c of cxs) {
      const u = String(c.get('vendedor_user') || '')
      var nome = ''
      try {
        if (u !== '') nome = String($app.findRecordById('users', u).get('name') || '')
      } catch (eU) {}
      L(
        'CX ' +
          c.id +
          ' papel=' +
          c.get('papel') +
          ' ativo=' +
          c.get('ativo') +
          ' emp=' +
          c.get('empresa') +
          ' nome=' +
          (nome || c.get('nome_exibicao')) +
          ' num=*' +
          dig(c.get('numero')).slice(-4) +
          ' sess=' +
          (String(c.get('session_id') || '') !== '' ? 'sim' : 'nao') +
          ' modeloAv=' +
          c.get('modelo_aviso_vendedor') +
          ' apres=' +
          c.get('apresentacao_ativa') +
          ' status=' +
          c.get('ultimo_status_conexao'),
      )
    }
    for (const c of cxs) {
      if (String(c.get('papel')) !== 'central' || c.get('ativo') !== true) continue
      const sess = String(c.get('session_id') || '')
      var chave = ''
      try {
        const n = String(c.get('nome_segredo_chave') || '')
        if (n !== '') chave = String($secrets.get(n) || '')
        if (chave === '') chave = String($secrets.get('DAPI_USER_KEY') || '')
      } catch (eK) {}
      try {
        const r = $http.send({
          url:
            'https://api.d-api.cloud/api/v1/connections/cloud-api/' +
            encodeURIComponent(sess) +
            '/templates',
          method: 'GET',
          headers: { Authorization: chave, Accept: 'application/json' },
          timeout: 25,
        })
        var b = r.body
        if (Array.isArray(b)) b = String.fromCharCode.apply(null, b)
        L('TPL central ' + c.id + ' http=' + r.statusCode)
        var j = null
        try {
          j = JSON.parse(String(b))
        } catch (eJ) {
          L('TPL corpo ' + String(b).slice(0, 200))
        }
        var lista = j ? j.data || j.templates || j : []
        if (!Array.isArray(lista)) lista = []
        for (const t of lista) {
          var corpo = ''
          try {
            for (const cp of t.components || [])
              if (String(cp.type).toUpperCase() === 'BODY') corpo = String(cp.text || '')
          } catch (eC) {}
          const nv = (corpo.match(/\{\{\d+\}\}/g) || []).length
          L(
            'TPL ' +
              t.name +
              ' | ' +
              t.status +
              ' | ' +
              t.category +
              ' | ' +
              t.language +
              ' | vars=' +
              nv +
              ' | ' +
              corpo.slice(0, 90).replace(/\n/g, ' '),
          )
        }
      } catch (eT) {
        L('TPL erro ' + String(eT).slice(0, 120))
      }
    }
    const d = new Date(Date.now() - 48 * 3600e3).toISOString().replace('T', ' ')
    const envs = $app.findRecordsByFilter(
      'whatsapp_envios',
      "fixture=false && created>='" + d + "'",
      '-created',
      2000,
      0,
    )
    const agg = {}
    for (const v of envs) {
      const mot = String(v.get('motivo') || '')
      if (mot.indexOf('aviso') < 0 && mot.indexOf('transf') < 0 && mot.indexOf('apres') < 0)
        continue
      const k =
        mot +
        ' *' +
        dig(v.get('destino_telefone')).slice(-4) +
        ' ' +
        v.get('estado') +
        ' ' +
        String(v.get('ultimo_erro') || '').slice(0, 60)
      agg[k] = (agg[k] || 0) + 1
    }
    L('ENV total48h=' + envs.length)
    for (const k in agg) L('ENV ' + k + ' x' + agg[k])
  } catch (e) {
    L('ERRO ' + String(e).slice(0, 150))
  }
})
