/// <reference path="../pb_data/types.d.ts" />
/**
 * Migração 0203 — segurança de acessos (02/12/2026, consultor).
 *
 * 1. A conta FIXTURE de gestão do fechamento (e-mail com
 *    'gestao.fixture.fechamento') perde `manage_access` em todos os grants.
 *    Conta de teste não pode gerir acessos de gente real (trocar senha,
 *    suspender, dar permissão).
 * 2. Todo grant com role 'agencia' fica só de leitura: mantém apenas as ações
 *    que começam com 'read_'. A 0193 já tirava manage_/write_; aqui fecha o
 *    resto (approve_*, review_*, request_analysis etc.).
 *
 * Cada grant alterado gera um registro em access_audit (acao
 * 'seguranca_0203') com as ações de antes e de depois. A reversão devolve as
 * ações de antes. Rodar de novo não muda nada.
 */
migrate(
  (app) => {
    const lerL = (r) => {
      try {
        if (Array.isArray(r) && r.length > 0 && typeof r[0] === 'number') {
          return JSON.parse(String.fromCharCode.apply(null, r))
        }
        if (typeof r === 'string') return r === '' ? [] : JSON.parse(r)
        return r || []
      } catch (x) {
        return []
      }
    }
    const agora = new Date().toISOString()
    var colAud = null
    try {
      colAud = app.findCollectionByNameOrId('access_audit')
    } catch (eCol) {}
    const auditar = (g, antes, depois, motivo) => {
      if (!colAud) return
      try {
        const au = new Record(colAud)
        au.set('at', agora)
        au.set('acao', 'seguranca_0203')
        au.set('alvo', g.id)
        au.set('detalhe', { migracao: '0203', motivo: motivo, antes: antes, depois: depois })
        au.set('empresa', String(g.get('empresa') || ''))
        app.save(au)
      } catch (eAu) {
        console.log('0203: auditoria falhou -> ' + String(eAu).slice(0, 120))
      }
    }

    // ---------- 1. fixture de gestão sem manage_access ----------
    var nFix = 0
    var contasFix = 0
    try {
      const us = app.findRecordsByFilter('users', "email~'gestao.fixture.fechamento'", '', 20, 0)
      contasFix = us.length
      for (const u of us) {
        const gs = app.findRecordsByFilter('access_grants', "user_id='" + u.id + "'", '', 50, 0)
        for (const g of gs) {
          const antes = lerL(g.get('actions'))
          if (!Array.isArray(antes) || antes.indexOf('manage_access') < 0) continue
          const depois = antes.filter((a) => String(a) !== 'manage_access')
          g.set('actions', JSON.stringify(depois))
          app.save(g)
          auditar(g, antes, depois, 'fixture de gestao nao gere acessos')
          nFix++
        }
      }
    } catch (e1) {
      console.log('0203: falhou fixture -> ' + String(e1).slice(0, 150))
    }
    console.log(
      '0203: contas fixture encontradas = ' + contasFix + ', grants sem manage_access = ' + nFix,
    )

    // ---------- 2. agência só leitura ----------
    var nAg = 0
    var totalAg = 0
    try {
      const gs = app.findRecordsByFilter('access_grants', "role='agencia'", '', 500, 0)
      totalAg = gs.length
      for (const g of gs) {
        const antes = lerL(g.get('actions'))
        if (!Array.isArray(antes)) continue
        const depois = antes.filter((a) => String(a).indexOf('read_') === 0)
        if (depois.length === antes.length) continue
        g.set('actions', JSON.stringify(depois))
        app.save(g)
        auditar(g, antes, depois, 'agencia so leitura')
        nAg++
      }
    } catch (e2) {
      console.log('0203: falhou grants da agencia -> ' + String(e2).slice(0, 150))
    }
    console.log('0203: grants de agencia = ' + totalAg + ', ajustados para so leitura = ' + nAg)
  },
  (app) => {
    const lerO = (r) => {
      try {
        if (Array.isArray(r) && r.length > 0 && typeof r[0] === 'number') {
          return JSON.parse(String.fromCharCode.apply(null, r))
        }
        if (typeof r === 'string') return JSON.parse(r)
        return r || {}
      } catch (x) {
        return {}
      }
    }
    // devolve aos grants as ações de antes desta migração
    try {
      const aus = app.findRecordsByFilter('access_audit', "acao='seguranca_0203'", '', 500, 0)
      var n = 0
      for (const au of aus) {
        const d = lerO(au.get('detalhe'))
        if (!d || !Array.isArray(d.antes)) continue
        try {
          const g = app.findRecordById('access_grants', String(au.get('alvo') || ''))
          g.set('actions', JSON.stringify(d.antes))
          app.save(g)
          n++
        } catch (eG) {}
      }
      console.log('0203 revertida: ' + n + ' grant(s) com as acoes de antes')
    } catch (e) {
      console.log('0203 revert: ' + String(e).slice(0, 120))
    }
  },
)
