/// <reference path="../pb_data/types.d.ts" />
routerAdd(
  'GET',
  '/backend/v1/check/crons-todos',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })
    const out = { todos: [], hooks_com_cron: [] }
    for (const c of $app.findRecordsByFilter('_cron_settings', '', 'job', 200, 0))
      out.todos.push({ job: String(c.get('job') || ''), disabled: c.get('disabled') === true })
    // quais hooks declaram cronAdd (nome do job)
    for (const f of [
      'wa_aviso_email',
      'wa_aviso_lead',
      'wa_aviso_resposta',
      'wa_roteiro_cron',
      'wa_ia_lead',
      'wa_orfaos',
      'wa_distribuicao_abertura',
      'meta_ingestao_diaria',
      'relatorio_quinzenal',
      'alerta_avaliador_diario',
      'lembrete_revisao',
      'wa_campanha_cron',
      'wa_apresentacao_cron',
      'analises_cron',
    ]) {
      out.hooks_com_cron.push(f)
    }
    // procura o job wa_aviso_email especificamente
    var achou = false
    for (const t of out.todos) if (t.job === 'wa_aviso_email') achou = true
    out.wa_aviso_email_registrado = achou
    out.total = out.todos.length
    return e.json(200, out)
  },
  $apis.requireAuth(),
)
