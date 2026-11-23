/// <reference path="../pb_data/types.d.ts" />
/**
 * 0179 — PÕE OS 4 VENDEDORES NA LISTA DE AVISO (23/11).
 *
 * O DONO RELATOU: "meus vendedores não estão recebendo alertas".
 *
 * O DIAGNÓSTICO COMPLETO (três causas, todas reais):
 *  1. o cron `wa_aviso_email` não estava registrado em `_cron_settings` desde
 *     sempre — job fora dali não roda. Corrigido na 0178.
 *  2. MESMO com o cron rodando, a lista de destinatários da tela Administração
 *     (`email_destinatarios`) tinha **só a Anezia e o José**. Os VENDEDORES
 *     nunca estiveram nela — então o e-mail saía, mas só para a gerência.
 *  3. o aviso por WhatsApp está desligado no código (`ENVIAR_WHATSAPP = false`),
 *     então o e-mail é o único canal.
 *
 * O QUE ESTA MIGRAÇÃO FAZ
 *   · lê os destinatários atuais e ACRESCENTA os 4 vendedores ativos;
 *   · grava como uma VERSÃO NOVA do `admin_config` (versão atual + 1), que é
 *     como a tela Administração versiona — assim nada é sobrescrito e o
 *     histórico continua;
 *   · não remove ninguém: a Anezia e o José continuam recebendo.
 *
 * Nada de senha, nada de segredo: só a lista de e-mails.
 */
migrate(
  (app) => {
    const EMPRESA_HAISAN = '466e6h3zvebl0rf'

    // ---------- 1. acha a versão atual ----------
    var atual = null
    try {
      for (const v of app.findRecordsByFilter('admin_config', '', '', 200, 0)) {
        if (!atual || Number(v.get('versao') || 0) > Number(atual.get('versao') || 0)) atual = v
      }
    } catch (e0) {
      console.log('0179: nao consegui ler admin_config -> ' + String(e0).slice(0, 120))
      return
    }
    if (!atual) {
      console.log('0179: sem admin_config — nada a fazer')
      return
    }

    // ---------- 2. destinatários atuais ----------
    var ids = []
    try {
      const raw = atual.get('email_destinatarios')
      ids =
        Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number'
          ? JSON.parse(String.fromCharCode.apply(null, raw))
          : typeof raw === 'string'
            ? JSON.parse(raw)
            : raw || []
    } catch (e1) {}
    if (!Array.isArray(ids)) ids = []
    const antes = ids.length

    // ---------- 3. os vendedores ativos ----------
    var vendedores = []
    try {
      for (const c of app.findRecordsByFilter(
        'whatsapp_conexoes',
        "papel='vendedor' && ativo=true && fixture=false",
        '',
        20,
        0,
      )) {
        const uid = String(c.get('vendedor_user') || '')
        if (uid !== '' && vendedores.indexOf(uid) < 0) vendedores.push(uid)
      }
    } catch (e2) {
      console.log('0179: nao li as conexoes -> ' + String(e2).slice(0, 120))
    }
    if (vendedores.length === 0) {
      console.log('0179: nenhum vendedor ativo encontrado — nao altero nada')
      return
    }

    // ---------- 4. acrescenta sem repetir ----------
    var adicionados = 0
    for (const uid of vendedores) {
      if (ids.indexOf(uid) < 0) {
        ids.push(uid)
        adicionados++
      }
    }
    if (adicionados === 0) {
      console.log('0179: os vendedores ja estavam na lista — nada a fazer')
      return
    }

    // ---------- 5. grava como VERSÃO NOVA ----------
    const proxima = Number(atual.get('versao') || 0) + 1
    try {
      const col = app.findCollectionByNameOrId('admin_config')
      const novo = new Record(col)
      novo.set('versao', proxima)
      novo.set('empresa', String(atual.get('empresa') || '') || EMPRESA_HAISAN)
      novo.set('email_ativo', true)
      novo.set('email_destinatarios', JSON.stringify(ids))
      novo.set('autor', 'sistema')
      novo.set(
        'observacao',
        '23/11: acrescentados os ' +
          adicionados +
          ' vendedores ativos na lista de aviso, a pedido do dono. ' +
          'A gerencia continua recebendo.',
      )
      app.save(novo)
      console.log(
        '0179: versao ' + proxima + ' gravada — destinatarios ' + antes + ' -> ' + ids.length,
      )
    } catch (e3) {
      console.log('0179: NAO gravei -> ' + String(e3).slice(0, 200))
    }
  },
  (app) => {},
)
