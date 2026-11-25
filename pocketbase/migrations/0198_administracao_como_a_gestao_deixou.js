/// <reference path="../pb_data/types.d.ts" />
/**
 * 0198 — ADMINISTRAÇÃO DE VOLTA AO QUE A GESTÃO DEIXOU (25/11, consultor).
 *
 * O QUE ACONTECEU
 *   A 0179 (23/11) gravou uma versão nova de `admin_config` só com os campos
 *   de e-mail (`email_ativo=true` + destinatários). Os outros campos nasceram
 *   vazios, e campo booleano vazio é `false`:
 *     · `aviso_vendedor_ativo` → false: o aviso pelo WhatsApp ao vendedor
 *       quando o cliente responde na central parou (último em 23/11 12:58Z);
 *     · `resumo_*`, `responder_sistema` e preços → vazios/zero.
 *   E o e-mail de lead novo, desligado a pedido da gestão em 05/11 (v0.0.535),
 *   voltou a sair a cada 5 minutos.
 *   É o mesmo defeito corrigido em 18/11 no "voltar versão" da tela.
 *
 * O QUE ESTA MIGRAÇÃO FAZ (decisão do consultor com o Rodrigo, 25/11)
 *   Grava UMA versão nova (vale a de maior `versao`, como em toda a tela):
 *     · `email_ativo` = false (como a gestão pediu em 05/11);
 *     · `aviso_vendedor_ativo` = true (nasce ligada, decisão do dono, CA-3-112);
 *     · `resumo_*`, `responder_sistema`, `preco_*`: campo a campo, o valor de
 *       ANTES da 0179 — a não ser que alguém tenha mudado aquele campo pela tela
 *       depois da 0179; aí vale o que a pessoa gravou por último;
 *     · `email_destinatarios`: mantém a lista atual (fica guardada, sem uso).
 *   Não apaga nenhuma versão: o histórico continua na tela.
 *
 * Idempotente: se a versão vigente já é desta migração, não faz nada.
 */
migrate(
  (app) => {
    const MARCA = '25/11 consultor:'
    const EMPRESA_HAISAN = '466e6h3zvebl0rf'
    const LISTAS = ['resumo_horarios', 'resumo_dias', 'resumo_destinatarios', 'responder_sistema']
    const BOOLS = ['resumo_ativo']
    const NUMS = ['preco_marketing', 'preco_utilidade']

    const ler = (raw) => {
      try {
        if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number') {
          return JSON.parse(String.fromCharCode.apply(null, raw))
        }
        if (typeof raw === 'string') return raw === '' ? [] : JSON.parse(raw)
        return raw || []
      } catch (x) {
        return []
      }
    }
    const norm = (campo, raw) => {
      if (LISTAS.indexOf(campo) >= 0) return JSON.stringify(ler(raw))
      if (BOOLS.indexOf(campo) >= 0) return raw === true
      return Number(raw || 0)
    }

    // ---------- versões da tela (as do interruptor da agência têm versao <= 0) ----------
    var vs = []
    try {
      vs = app.findRecordsByFilter('admin_config', 'versao > 0', '', 1000, 0)
    } catch (e0) {
      console.log('0198: nao consegui ler admin_config -> ' + String(e0).slice(0, 160))
      return
    }
    if (!vs || vs.length === 0) {
      console.log('0198: sem admin_config — nada a fazer')
      return
    }
    vs.sort((a, b) => Number(a.get('versao') || 0) - Number(b.get('versao') || 0))
    const atual = vs[vs.length - 1]
    if (String(atual.get('observacao') || '').indexOf(MARCA) === 0) {
      console.log('0198: ja aplicada (versao ' + atual.get('versao') + ')')
      return
    }

    // ---------- a versão gravada pela 0179 e a de antes dela ----------
    var i179 = -1
    for (var i = 0; i < vs.length; i++) {
      if (String(vs[i].get('observacao') || '').indexOf('23/11: acrescentados') === 0) i179 = i
    }
    const v179 = i179 >= 0 ? vs[i179] : null
    const antes = i179 > 0 ? vs[i179 - 1] : null

    const valor = {}
    const origem = {}
    for (const c of LISTAS.concat(BOOLS).concat(NUMS)) {
      valor[c] = norm(c, atual.get(c))
      origem[c] = 'vigente'
      if (v179 && antes) {
        var mudouDepois = false
        for (var j = i179 + 1; j < vs.length; j++) {
          if (String(norm(c, vs[j].get(c))) !== String(norm(c, v179.get(c)))) mudouDepois = true
        }
        if (!mudouDepois) {
          valor[c] = norm(c, antes.get(c))
          origem[c] = 'antes_0179(v' + antes.get('versao') + ')'
        }
      }
    }

    // ---------- grava a versão nova ----------
    const proxima = Number(atual.get('versao') || 0) + 1
    try {
      const col = app.findCollectionByNameOrId('admin_config')
      const nv = new Record(col)
      nv.set('versao', proxima)
      nv.set('empresa', String(atual.get('empresa') || '') || EMPRESA_HAISAN)
      nv.set('email_ativo', false)
      nv.set('aviso_vendedor_ativo', true)
      nv.set('email_destinatarios', JSON.stringify(ler(atual.get('email_destinatarios'))))
      for (const c of LISTAS) nv.set(c, valor[c])
      for (const c of BOOLS) nv.set(c, valor[c] === true)
      for (const c of NUMS) nv.set(c, Number(valor[c] || 0))
      nv.set('autor_id', '')
      nv.set('autor_nome', 'Consultor Adapta')
      nv.set(
        'observacao',
        MARCA +
          ' e-mail de lead desligado (pedido da gestao em 05/11) e aviso ao vendedor pelo WhatsApp religado;' +
          ' resumo, responder pelo sistema e precos como antes da 0179.',
      )
      app.save(nv)
      console.log(
        '0198: versao ' +
          proxima +
          ' gravada (vigente era ' +
          atual.get('versao') +
          ', 0179 = ' +
          (v179 ? v179.get('versao') : 'nao achada') +
          '). email_ativo=false, aviso_vendedor_ativo=true, resumo_ativo=' +
          (valor.resumo_ativo === true) +
          ' [' +
          origem.resumo_ativo +
          '], responder_sistema=' +
          ler(valor.responder_sistema).length +
          ' pessoa(s) [' +
          origem.responder_sistema +
          '], preco_marketing=' +
          valor.preco_marketing +
          ' [' +
          origem.preco_marketing +
          ']',
      )
    } catch (e1) {
      console.log('0198: NAO gravei -> ' + String(e1).slice(0, 200))
    }
  },
  (app) => {},
)
