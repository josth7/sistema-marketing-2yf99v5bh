/// <reference path="../pb_data/types.d.ts" />
// Desativado (19/11): diagnóstico dos avisos ao vendedor já rodou. Este arquivo
// existe só para substituir a cópia que ficou no servidor; o cron não faz nada.
cronAdd('tmp_1911_diag_avisos', '0 0 1 1 *', () => {})
