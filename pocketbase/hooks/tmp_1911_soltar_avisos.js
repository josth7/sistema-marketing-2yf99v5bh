/// <reference path="../pb_data/types.d.ts" />
// Desativado (19/11): a etapa 1 soltou 4 avisos e a Meta recusou com
// "Re-engagement message" (janela fechada). A etapa 2 não foi feita.
// Este arquivo existe só para substituir a cópia do servidor; o cron não faz nada.
cronAdd('tmp_1911_soltar_avisos', '0 0 1 1 *', () => {})
