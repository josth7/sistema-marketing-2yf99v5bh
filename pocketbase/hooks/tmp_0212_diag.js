/// <reference path="../pb_data/types.d.ts" />
/**
 * tmp_0212_diag — diagnóstico TEMPORÁRIO de 02/12/2026 (consultor), só leitura.
 * Passo 2: o "bom dia" de cada vendedor chega na central? É gravado? Os avisos
 * guardados são soltos? Não grava nada. Depois da leitura vira stub.
 */
cronAdd('tmp_0212_diag', '* * * * *', () => {
  const L = (s) => console.log('DIAG0212B ' + s)
  const dig = (x) => String(x || '').replace(/\D/g, '')
  try {
    const cen = $app.findRecordsByFilter(
      'whatsapp_conexoes',
      "papel='central' && ativo=true && fixture=false",
      '',
      1,
      0,
    )[0]
    const d72 = new Date(Date.now() - 72 * 3600e3).toISOString().replace('T', ' ')
    const vs = $app.findRecordsByFilter(
      'whatsapp_conexoes',
      "papel='vendedor' && ativo=true && fixture=false",
      '',
      20,
      0,
    )
    for (const v of vs) {
      var num = dig(v.get('numero'))
      const u8 = num.slice(-8)
      var nome = ''
      try {
        nome = String(
          $app.findRecordById('users', String(v.get('vendedor_user'))).get('name') || '',
        )
      } catch (eU) {}
      var ent = []
      try {
        ent = $app.findRecordsByFilter(
          'whatsapp_mensagens',
          "conexao='" +
            cen.id +
            "' && direcao='entrada' && contato_telefone~'" +
            u8 +
            "' && created>='" +
            d72 +
            "'",
          '-created',
          50,
          0,
        )
      } catch (eE) {}
      var evs = []
      try {
        evs = $app.findRecordsByFilter(
          'whatsapp_eventos',
          "created>='" + d72 + "' && payload~'" + u8 + "'",
          '-created',
          50,
          0,
        )
      } catch (eV) {
        L('evento filtro falhou ' + String(eV).slice(0, 80))
      }
      var soltos = 0
      var guard = 0
      try {
        soltos = $app.findRecordsByFilter(
          'whatsapp_envios',
          "motivo='aviso_vendedor' && destino_telefone~'" +
            u8 +
            "' && estado='enviado' && created>='" +
            d72 +
            "'",
          '',
          500,
          0,
        ).length
        guard = $app.findRecordsByFilter(
          'whatsapp_envios',
          "motivo='aviso_vendedor' && destino_telefone~'" +
            u8 +
            "' && estado='fora_da_janela_sem_modelo'",
          '',
          2000,
          0,
        ).length
      } catch (eS) {}
      L(
        nome +
          ' *' +
          num.slice(-4) +
          ' | entradas na central 72h=' +
          ent.length +
          (ent.length ? ' (ultima ' + String(ent[0].get('created')).slice(0, 16) + ')' : '') +
          ' | eventos com o numero 72h=' +
          evs.length +
          (evs.length
            ? ' (ultimo ' +
              String(evs[0].get('created')).slice(0, 16) +
              ' ' +
              String(evs[0].get('tipo') || evs[0].get('evento') || '') +
              ')'
            : '') +
          ' | avisos enviados 72h=' +
          soltos +
          ' | guardados agora=' +
          guard,
      )
    }
  } catch (e) {
    L('ERRO ' + String(e).slice(0, 150))
  }
})
