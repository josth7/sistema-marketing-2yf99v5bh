/// <reference path="../pb_data/types.d.ts" />
/**
 * 0178 — REGISTRA O CRON QUE AVISA O VENDEDOR POR E-MAIL (23/11).
 *
 * O PROBLEMA (relatado pelo dono: "meus vendedores não estão recebendo alertas")
 *
 *   1. o hook `wa_aviso_email.js` declara um cronAdd de 5 em 5 minutos,
 *      MAS o job NÃO está em `_cron_settings`. Lição conhecida do projeto:
 *      **job fora de `_cron_settings` simplesmente não roda.** Por isso o envio
 *      nunca acontece — e nada dá erro, o que esconde o problema.
 *   2. o aviso por WhatsApp está desligado no código (`ENVIAR_WHATSAPP = false`
 *      em `wa_aviso_lead.js`), então o único canal que sobra é o e-mail.
 *   3. os últimos eventos `aviso_email` são de **05/11** — nada desde então,
 *      confirmando que parou.
 *
 * O QUE FAZ
 *   · cria a linha `wa_aviso_email` em `_cron_settings`, ativa;
 *   · a expressão do horário vive no `cronAdd` do hook (a coleção não tem
 *     campo de expressão), então não há o que definir aqui além de habilitar.
 *
 * Idempotente: se já existir, só reativa.
 */
migrate(
  (app) => {
    const JOB = 'wa_aviso_email'

    var existentes = []
    try {
      existentes = app.findRecordsByFilter('_cron_settings', "job='" + JOB + "'", '', 5, 0)
    } catch (e0) {
      console.log('0178: nao consegui ler _cron_settings -> ' + String(e0).slice(0, 120))
      return
    }

    if (existentes.length > 0) {
      for (const r of existentes) {
        try {
          if (r.get('disabled') === true) {
            r.set('disabled', false)
            app.save(r)
            console.log('0178: ' + JOB + ' reativado')
          } else {
            console.log('0178: ' + JOB + ' ja estava ativo')
          }
        } catch (e1) {
          console.log('0178: falhou ao reativar -> ' + String(e1).slice(0, 120))
        }
      }
      return
    }

    try {
      const col = app.findCollectionByNameOrId('_cron_settings')
      const r = new Record(col)
      r.set('job', JOB)
      r.set('disabled', false)
      r.set(
        'reason',
        'criado 23/11: o alerta de lead novo por e-mail nunca rodou porque a linha nao existia',
      )
      r.set('label', 'Aviso de lead novo por e-mail')
      app.save(r)
      console.log('0178: ' + JOB + ' CRIADO e ativo')
    } catch (e2) {
      console.log('0178: NAO criei -> ' + String(e2).slice(0, 160))
    }
  },
  (app) => {
    try {
      for (const r of app.findRecordsByFilter('_cron_settings', "job='wa_aviso_email'", '', 5, 0)) {
        r.set('disabled', true)
        app.save(r)
      }
    } catch (e3) {}
  },
)
