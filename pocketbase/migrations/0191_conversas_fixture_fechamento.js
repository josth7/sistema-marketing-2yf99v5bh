/// <reference path="../pb_data/types.d.ts" />
/**
 * Migração 0191 — conversas fixture do elenco de teste (SPEC-4-003, 23/11).
 *
 * Cria, SÓ na empresa TESTE e só com fixture=true:
 *   - lead "FIXTURE fechamento conversa L1", dono = leitor fixture;
 *   - conversa do leitor (lead L1) e conversa do vendedor (lead V1 da 0190),
 *     ambas na conexão fixture do vendedor (DESLIGADA);
 *   - uma mensagem de saída em cada conversa (texto "FIXTURE ...").
 * Telefone: rótulo fictício não numérico ("FIXTURE-L1"/"FIXTURE-V1"), que não
 * é número de ninguém e não pode ser discado. Estado "sem_ia" e última
 * mensagem de saída: o robô não atende e nada fica "esperando resposta".
 * Rodar de novo não duplica (procura antes de criar). Não toca em dado real.
 */
migrate(
  (app) => {
    var idTeste = ''
    try {
      const es = app.findRecordsByFilter('empresas', "apelido='TESTE'", '', 1, 0)
      if (es.length > 0) idTeste = es[0].id
    } catch (e0) {}
    if (idTeste === '') {
      console.log('0191: empresa TESTE nao existe — abortando')
      return
    }
    const ids = {}
    for (const p of [
      ['leitor', 'leitor.fixture.fechamento@haisan.com.br'],
      ['vendedor', 'vendedor.fixture.fechamento@haisan.com.br'],
    ]) {
      try {
        const us = app.findRecordsByFilter('users', "email='" + p[1] + "'", '', 1, 0)
        if (us.length > 0) ids[p[0]] = us[0].id
      } catch (e1) {}
    }
    if (!ids.leitor || !ids.vendedor) {
      console.log('0191: elenco da 0190 incompleto — abortando')
      return
    }
    var cx = null
    try {
      const cs = app.findRecordsByFilter(
        'whatsapp_conexoes',
        "vendedor_user='" + ids.vendedor + "' && fixture=true",
        '',
        1,
        0,
      )
      if (cs.length > 0) cx = cs[0]
    } catch (e2) {}
    if (!cx) {
      console.log('0191: conexao fixture do vendedor nao existe — abortando')
      return
    }

    // lead do leitor
    const colL = app.findCollectionByNameOrId('crm_leads')
    var leadL = null
    try {
      const ja = app.findRecordsByFilter(
        colL,
        "nome='FIXTURE fechamento conversa L1' && fixture=true",
        '',
        1,
        0,
      )
      if (ja.length > 0) leadL = ja[0]
    } catch (e3) {}
    if (!leadL) {
      try {
        leadL = new Record(colL)
        leadL.set('nome', 'FIXTURE fechamento conversa L1')
        leadL.set('status', 'entrada_lead')
        leadL.set('owner_id', ids.leitor)
        leadL.set('fixture', true)
        leadL.set('empresa', idTeste)
        leadL.set('observacoes', 'elenco de teste do fechamento (SPEC-4-003)')
        app.save(leadL)
      } catch (e4) {
        console.log('0191: falhou lead L1 -> ' + String(e4).slice(0, 150))
        return
      }
    }
    var leadV = null
    try {
      const jv = app.findRecordsByFilter(
        colL,
        "nome='FIXTURE fechamento lead V1' && fixture=true",
        '',
        1,
        0,
      )
      if (jv.length > 0) leadV = jv[0]
    } catch (e5) {}
    if (!leadV) {
      console.log('0191: lead V1 da 0190 nao existe — abortando')
      return
    }

    const colC = app.findCollectionByNameOrId('whatsapp_conversas')
    const colM = app.findCollectionByNameOrId('whatsapp_mensagens')
    const quando = '2026-11-01 12:00:00.000Z'
    for (const c of [
      { rotulo: 'FIXTURE-L1', nome: 'FIXTURE conversa do leitor', lead: leadL.id },
      { rotulo: 'FIXTURE-V1', nome: 'FIXTURE conversa do vendedor', lead: leadV.id },
    ]) {
      try {
        const ja = app.findRecordsByFilter(
          colC,
          "contato_telefone='" + c.rotulo + "' && fixture=true",
          '',
          1,
          0,
        )
        if (ja.length > 0) continue
        const r = new Record(colC)
        r.set('conexao', cx.id)
        r.set('contato_telefone', c.rotulo)
        r.set('contato_nome', c.nome)
        r.set('lead', c.lead)
        r.set('ultima_mensagem_em', quando)
        r.set('ultima_previa', 'FIXTURE mensagem de teste')
        r.set('ultimo_autor', 'vendedor')
        r.set('total_mensagens', 1)
        r.set('estado', 'sem_ia')
        r.set('fixture', true)
        r.set('interna', false)
        r.set('nao_cliente', false)
        r.set('empresa', idTeste)
        app.save(r)
        const m = new Record(colM)
        m.set('conexao', cx.id)
        m.set('lead', c.lead)
        m.set('contato_telefone', c.rotulo)
        m.set('contato_nome', c.nome)
        m.set('direcao', 'saida')
        m.set('autor', 'vendedor')
        m.set('tipo', 'text')
        m.set('texto', 'FIXTURE mensagem de teste (' + c.rotulo + ')')
        m.set('enviada_em', quando)
        m.set('fixture', true)
        m.set('empresa', idTeste)
        try {
          app.save(m)
        } catch (eM) {
          console.log('0191: mensagem ' + c.rotulo + ' nao salvou -> ' + String(eM).slice(0, 120))
        }
        console.log('0191: conversa ' + c.rotulo + ' criada')
      } catch (e6) {
        console.log('0191: falhou conversa ' + c.rotulo + ' -> ' + String(e6).slice(0, 150))
      }
    }
    console.log('0191: pronto')
  },
  (app) => {
    // remove só o que esta migração criou (fixture=true, rótulos FIXTURE-*)
    try {
      for (const col of ['whatsapp_mensagens', 'whatsapp_conversas']) {
        const rs = app.findRecordsByFilter(
          col,
          "fixture=true && (contato_telefone='FIXTURE-L1' || contato_telefone='FIXTURE-V1')",
          '',
          20,
          0,
        )
        for (const r of rs) app.delete(r)
      }
      const ls = app.findRecordsByFilter(
        'crm_leads',
        "nome='FIXTURE fechamento conversa L1' && fixture=true",
        '',
        5,
        0,
      )
      for (const l of ls) app.delete(l)
    } catch (e) {
      console.log('0191 revert: ' + String(e).slice(0, 120))
    }
  },
)
