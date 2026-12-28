/// <reference path="../pb_data/types.d.ts" />
/**
 * Migração 0200 — cadastra a empresa **Dzien** (pedido do dono).
 *
 * Decisões do dono (respostas à consultoria):
 *   - só o nome "Dzien" — sem CNPJ e sem dados extras;
 *   - SEM conta de Meta Ads por enquanto: nenhum segredo, nenhuma integração;
 *   - empresa ativa, igual aos demais registros reais.
 *
 * O que faz (mesmo formato que a tela "Nova empresa" grava):
 *   1. cria a empresa `Dzien` (ativa, apelido = nome, CNPJ vazio);
 *   2. cria a configuração de atendimento EM BRANCO e DESLIGADA, como a da 0170.
 *
 * Idempotente: se já existir uma empresa com esse nome, não cria de novo.
 */
migrate(
  (app) => {
    var idDzien = ''
    try {
      const es = app.findRecordsByFilter('empresas', "nome='Dzien'", '', 1, 0)
      if (es.length > 0) idDzien = es[0].id
    } catch (e0) {}

    if (idDzien === '') {
      try {
        const colE = app.findCollectionByNameOrId('empresas')
        const emp = new Record(colE)
        emp.set('nome', 'Dzien')
        emp.set('apelido', 'Dzien')
        emp.set('cnpj', '')
        emp.set('ativa', true)
        emp.set('criada_em', new Date().toISOString())
        app.save(emp)
        idDzien = emp.id
        console.log('0200: empresa Dzien criada')
      } catch (e1) {
        console.log('0200: falhou criar Dzien -> ' + String(e1).slice(0, 150))
        return
      }
    } else {
      console.log('0200: Dzien ja existia')
    }

    try {
      const colA = app.findCollectionByNameOrId('atendimento_config')
      const ja = app.findRecordsByFilter(colA, "empresa='" + idDzien + "'", '', 1, 0)
      if (!ja || ja.length === 0) {
        const cfg = new Record(colA)
        cfg.set('versao', 1)
        cfg.set('ligado', false) // nasce DESLIGADO
        cfg.set('usar_horario', true)
        cfg.set('hora_inicio', '08:00')
        cfg.set('hora_fim', '17:30')
        cfg.set('dias', JSON.stringify([1, 2, 3, 4, 5]))
        cfg.set('janela_min', 720)
        cfg.set('textos', JSON.stringify({}))
        cfg.set('faq', JSON.stringify([]))
        cfg.set('palavras', JSON.stringify({}))
        cfg.set('observacao', 'configuracao-modelo da Dzien — em branco')
        cfg.set('empresa', idDzien)
        app.save(cfg)
        console.log('0200: config-modelo da Dzien criada (vazia, desligada)')
      }
    } catch (e2) {
      console.log('0200: falhou config Dzien -> ' + String(e2).slice(0, 150))
    }
  },
  (app) => {
    // reversão: remove só a empresa Dzien criada por esta migração
    try {
      const es = app.findRecordsByFilter('empresas', "nome='Dzien'", '', 1, 0)
      for (const e of es) app.delete(e)
    } catch (e) {}
  },
)
