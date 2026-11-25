/// <reference path="../pb_data/types.d.ts" />
/**
 * A FILA REAL DE ENVIOS AO VENDEDOR (25/11).
 *
 * A coleção correta é `whatsapp_envios` (eu tinha olhado
 * `whatsapp_envios_fila`, que não existe). Aqui se vê, para hoje:
 *   · quantos envios foram criados;
 *   · em que ESTADO cada um ficou (enviado / erro / erro_definitivo /
 *     sem_numero ...);
 *   · os erros mais comuns;
 *   · a quem se destinavam.
 *
 * Só leitura.
 *
 * GET /backend/v1/check/fila-real
 */
routerAdd(
  'GET',
  '/backend/v1/check/fila-real',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    const app = $app
    const out = { ok: true, por_estado: {}, por_erro: {}, amostra: [], hoje: 0, sete_dias: 0 }

    // ---------- hoje ----------
    var hoje = []
    try {
      hoje = app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_envios'),
        "created>='2026-11-25 00:00'",
        '-created',
        300,
        0,
      )
    } catch (e0) {
      out.erro = String(e0).slice(0, 140)
      return e.json(200, out)
    }
    out.hoje = hoje.length

    for (const x of hoje) {
      const st = String(x.get('estado') || '(vazio)')
      out.por_estado[st] = (out.por_estado[st] || 0) + 1
      const er = String(x.get('ultimo_erro') || '')
      if (er !== '') out.por_erro[er.slice(0, 60)] = (out.por_erro[er.slice(0, 60)] || 0) + 1
    }

    out.amostra = []
    for (const x of hoje.slice(0, 10)) {
      out.amostra.push({
        hora: String(x.get('created') || '').slice(11, 16),
        destino: String(x.get('destino_telefone') || '').slice(-4),
        estado: String(x.get('estado') || ''),
        tentativas: Number(x.get('tentativas') || 0),
        erro: String(x.get('ultimo_erro') || '').slice(0, 50),
      })
    }

    // ---------- últimos 7 dias ----------
    try {
      const sem = app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_envios'),
        "created>='2026-11-19 00:00'",
        '-created',
        600,
        0,
      )
      out.sete_dias = sem.length
      out.por_estado_7d = {}
      for (const x of sem) {
        const st = String(x.get('estado') || '(vazio)')
        out.por_estado_7d[st] = (out.por_estado_7d[st] || 0) + 1
      }
    } catch (e1) {}

    // campos, para não errar o nome de novo
    try {
      const det = app.findCollectionByNameOrId('whatsapp_envios')
      out.campos = []
      for (const f of det.fields || []) out.campos.push(String(f.name))
    } catch (e2) {}

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
