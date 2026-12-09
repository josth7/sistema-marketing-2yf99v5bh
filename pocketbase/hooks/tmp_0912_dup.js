/// <reference path="../pb_data/types.d.ts" />
/**
 * DIAGNÓSTICO SÓ DE LEITURA — aviso de lead em duplicidade (consultor, 09/12/2026).
 * Relato da Anézia (09/12): aviso de lead novo em duplicidade. NÃO grava nem
 * envia nada: só lê e escreve no log. Roda uma vez por carga do servidor
 * (marca em $app.store()). Vira stub depois.
 *
 * Para cada aviso "cliente respondeu na central" (dedupe aviso_resposta|) diz
 * se ele tinha motivo: existe mensagem do cliente na central DEPOIS da
 * passagem ao vendedor e DEPOIS do aviso anterior, até o aviso? Se não,
 * é aviso repetido (o que a Anézia viu). Separa antes/depois da correção.
 *
 * Roda uma vez quando o servidor carrega e depois 1x por dia às 12:15 UTC
 * (09:15 de Brasília) para provar o "depois". Ler no log com nível >= 4
 * (linhas DUP0912). Virar stub após 2 ou 3 dias.
 */
cronAdd('tmp_0912_dup', '* * * * *', () => {
  const CORRECAO = '2026-12-09 19:21:00' // hora (UTC) em que a correção entrou
  var rodar = false
  try {
    const st = $app.store()
    if (!st.has('tmp_0912_dup_v5')) {
      st.set('tmp_0912_dup_v5', true)
      rodar = true
    }
  } catch (eSt) {}
  const h = new Date().toISOString().slice(11, 16)
  if (h === '12:15') rodar = true
  if (!rodar) return
  const L = (s) => console.warn('DUP0912 ' + s)
  const ms = (v) => {
    const t = new Date(String(v || '').replace(' ', 'T')).getTime()
    return isNaN(t) ? 0 : t
  }
  try {
    const agora = Date.now()
    const isoD = (x) => new Date(x).toISOString().replace('T', ' ').slice(0, 19)
    const tCorr = ms(CORRECAO)
    const avs = $app.findRecordsByFilter(
      'whatsapp_envios',
      "motivo='aviso_vendedor' && fixture=false && dedupe_key~'aviso_resposta|' && created>={:d}",
      '',
      3000,
      0,
      { d: isoD(agora - 7 * 86400000) },
    )
    // agrupa por cliente (telefone da chave) e ordena no tempo
    const porTel = {}
    for (const a of avs) {
      const tel = String(a.get('dedupe_key') || '').split('|')[1] || ''
      if (!porTel[tel]) porTel[tel] = []
      porTel[tel].push(a)
    }
    const c = {
      antes: { total: 0, sem_motivo: 0, junto_da_passagem: 0 },
      depois: { total: 0, sem_motivo: 0, junto_da_passagem: 0 },
    }
    const exemplos = []
    for (const tel in porTel) {
      const lista = porTel[tel]
        .slice()
        .sort((x, y) => String(x.get('created')).localeCompare(String(y.get('created'))))
      var anterior = 0
      for (const a of lista) {
        const tA = ms(a.get('created'))
        const b = tA >= tCorr ? c.depois : c.antes
        b.total++
        const cx = String(a.get('conexao') || '')
        var tTr = 0
        try {
          const cv = $app.findRecordsByFilter(
            'whatsapp_conversas',
            'conexao={:c} && contato_telefone={:t}',
            '',
            1,
            0,
            { c: cx, t: tel },
          )
          if (cv.length > 0) tTr = ms(cv[0].get('transferida_em'))
        } catch (eCv) {}
        if (tTr > 0 && tA >= tTr && tA - tTr < 5 * 60000) b.junto_da_passagem++
        const piso = Math.max(tTr, anterior)
        var temMotivo = false
        try {
          const ents = $app.findRecordsByFilter(
            'whatsapp_mensagens',
            "conexao={:c} && contato_telefone={:t} && direcao='entrada' && created>{:de} && created<={:ate}",
            '',
            5,
            0,
            { c: cx, t: tel, de: isoD(piso > 0 ? piso : tA - 6 * 3600000), ate: isoD(tA) },
          )
          temMotivo = ents.length > 0
        } catch (eE) {}
        if (!temMotivo) {
          b.sem_motivo++
          if (exemplos.length < 8)
            exemplos.push(
              String(a.get('created')).slice(5, 16) +
                ' tel*' +
                tel.slice(-4) +
                (tTr > 0 ? ' passagem ' + isoD(tTr).slice(5, 16) : ' sem passagem'),
            )
        }
        anterior = tA
      }
    }
    L(
      'avisos "respondeu na central" 7d: ' +
        JSON.stringify(c) +
        ' (corte da correcao ' +
        CORRECAO +
        ' UTC)',
    )
    L('exemplos sem motivo: ' + exemplos.join(' ; '))
    // leads duplicados (mesmos 8 últimos dígitos), para a prova antes/depois
    const leads = $app.findRecordsByFilter('crm_leads', 'fixture=false', '', 8000, 0)
    const g = {}
    var dup = 0
    for (const l of leads) {
      const k = String(l.get('telefone') || '')
        .replace(/\D/g, '')
        .slice(-8)
      if (k.length < 8) continue
      g[k] = (g[k] || 0) + 1
      if (g[k] === 2) dup++
    }
    L('leads reais = ' + leads.length + ' | telefones com 2+ leads = ' + dup)
    L('fim')
  } catch (e) {
    L('ERRO ' + String(e).slice(0, 200))
  }
})
