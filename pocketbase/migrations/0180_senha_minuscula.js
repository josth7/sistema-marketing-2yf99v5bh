/// <reference path="../pb_data/types.d.ts" />
/**
 * 0180 — senha da conta adm em MINÚSCULA (23/11).
 *
 * O dono tenta entrar com `haisan2026` (tudo minúsculo) e a senha gravada é
 * `Haisan2026` (H maiúsculo). A diferença de uma letra faz o login falhar e a
 * mensagem do sistema ("E-mail ou senha não conferem") não diz qual.
 *
 * Agora a senha é exatamente o que ele digita. Vem do segredo `SENHA_ADM_ECMM`.
 * Migração CONCLUI sem erro (lição 12/11: throw desfaz a transação).
 */
migrate(
  (app) => {
    var senha = ''
    try {
      senha = String($secrets.get('SENHA_ADM_ECMM') || '')
    } catch (e1) {}
    if (senha === '') {
      console.log('0180: segredo ausente — nada alterado')
      return
    }
    const us = app.findRecordsByFilter('users', "email='haisan.ecmm@gmail.com'", '', 1, 0)
    if (!us.length) {
      console.log('0180: conta nao existe')
      return
    }
    const u = us[0]
    const antes = String(u.get('updated') || '')
    try {
      u.setPassword(senha)
      app.save(u)
    } catch (e2) {
      console.log('0180: falhou -> ' + String(e2).slice(0, 140))
      return
    }
    const conf = app.findRecordById('users', u.id)
    const depois = String(conf.get('updated') || '')
    console.log(
      '0180: senha ' +
        (depois !== antes ? 'APLICADA' : 'NAO mudou') +
        ' (tamanho ' +
        senha.length +
        ')',
    )
    try {
      if (conf.get('verified') !== true) {
        conf.set('verified', true)
        app.save(conf)
      }
    } catch (e3) {}
  },
  (app) => {},
)
