/// <reference path="../pb_data/types.d.ts" />
/**
 * POR QUE O AVISO AO VENDEDOR NÃO SAI (25/11) — a prova final.
 *
 * A fila mostra 137 envios em 7 dias no estado `fora_da_janela_sem_modelo`.
 * Esse é o nome que o sistema dá para: **a Meta só deixa mandar texto livre
 * para quem falou com o número nas últimas 24 horas.** Fora disso, só com
 * TEMPLATE aprovado.
 *
 * Aqui se confirma:
 *   · os envios `fora_da_janela_sem_modelo` vão para os números dos VENDEDORES?
 *   · quantos são de hoje e de quais vendedores?
 *
 * Só leitura.
 *
 * GET /backend/v1/check/janela-vendedor
 */
routerAdd(
  'GET',
  '/backend/v1/check/janela-vendedor',
  (e) => {
    if (!e.auth) return e.json(401, { ok: false })

    const app = $app
    const out = { ok: true, por_vendedor: {}, total: 0, hoje: 0, exemplos: [] }

    // números dos vendedores
    const vendedores = {}
    try {
      for (const c of app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_conexoes'),
        "papel='vendedor' && ativo=true && fixture=false",
        '',
        20,
        0,
      )) {
        const n = String(c.get('numero') || '').replace(/\D/g, '')
        if (n !== '') vendedores[n.slice(-8)] = String(c.get('nome_exibicao') || '')
      }
    } catch (e0) {}

    // os envios bloqueados
    var bloq = []
    try {
      bloq = app.findRecordsByFilter(
        app.findCollectionByNameOrId('whatsapp_envios'),
        "estado='fora_da_janela_sem_modelo'",
        '-created',
        300,
        0,
      )
    } catch (e1) {
      out.erro = String(e1).slice(0, 140)
      return e.json(200, out)
    }

    out.total = bloq.length
    const hoje = new Date().toISOString().slice(0, 10)

    for (const x of bloq) {
      const dest = String(x.get('destino_telefone') || '').replace(/\D/g, '')
      const fim = dest.slice(-8)
      const nome = vendedores[fim] || '(nao e vendedor)'
      out.por_vendedor[nome] = (out.por_vendedor[nome] || 0) + 1
      if (String(x.get('created') || '').slice(0, 10) === hoje) out.hoje++
      if (out.exemplos.length < 8) {
        out.exemplos.push({
          em: String(x.get('created') || '').slice(0, 16),
          destino: dest.slice(-4),
          quem: nome,
          texto: String(x.get('texto') || x.get('mensagem') || '').slice(0, 60),
        })
      }
    }

    out.conclusao =
      out.hoje > 0
        ? 'SIM: ' +
          out.hoje +
          ' avisos ao vendedor bloqueados HOJE por falta de template (janela de 24h).'
        : 'Nao ha bloqueio por janela hoje — procurar outra causa.'

    // existe template aprovado cadastrado?
    out.templates = []
    try {
      for (const t of app.findRecordsByFilter(
        app.findCollectionByNameOrId('campanha_modelos'),
        '',
        '',
        20,
        0,
      )) {
        out.templates.push({
          nome: String(t.get('nome') || '').slice(0, 40),
          aprovado: t.get('aprovado') === true,
        })
      }
    } catch (e2) {}

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
