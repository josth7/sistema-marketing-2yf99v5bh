/**
 * Conteúdo da tela Ajuda (02/12/2026).
 *
 * Uma entrada por área do sistema, mais as seções gerais. Texto simples, sem
 * JSX. `rota` só existe quando a seção corresponde a uma tela do menu.
 */

export type SecaoAjuda = {
  id: string
  titulo: string
  rota?: string
  publico: string
  resumo: string
  passos?: string[]
  dicas?: string[]
}

export const SECOES_AJUDA: SecaoAjuda[] = [
  {
    id: 'primeiros-passos',
    titulo: 'Primeiros passos',
    publico: 'Todos',
    resumo:
      'Entre com seu e-mail e senha. Na primeira vez, troque a senha provisória por uma só sua. O menu mostra só as telas que o seu cargo permite: a barra de ícones à esquerda traz os grupos (Visão geral, Vendas, Marketing, Inteligência artificial, Administração) e, ao clicar, abre o painel com as telas do grupo.',
    passos: [
      'Abra https://sistema-marketing-1f51e.goskip.app e entre com seu e-mail e senha.',
      'Clique no ícone de chave (Minha senha), no pé da barra de ícones.',
      'Digite a senha atual, a senha nova (mínimo 8 caracteres) e repita.',
      'Clique em Alterar senha.',
      'Siga o tour guiado, que aparece sozinho no primeiro acesso.',
    ],
    dicas: [
      'A senha provisória vale 72 horas.',
      'Esqueceu a senha? Peça para a gestão redefinir em Acessos.',
      'Para ver o tour de novo, abra Ajuda e clique em Refazer o tour.',
      'Dono e gestão veem na tela inicial os Indicadores do negócio: investimento, leads, custo por lead, vendas e retorno, por quinzena ou mês.',
    ],
  },
  {
    id: 'empresas',
    titulo: 'Empresas e quem vê o quê',
    publico: 'Todos; trocar e criar empresa: só os donos (Josth e Anézia)',
    resumo:
      'Cada empresa (Haisan, Gol 7 e as novas) tem dados separados: clientes, conversas, números, avisos e configurações. Cada funcionário pertence a uma empresa só e vê apenas os dados dela. Os donos trocam de empresa pelo seletor no topo do painel do menu e criam empresa nova pelo botão + Nova empresa, logo abaixo do seletor.',
    passos: [
      'Clique em + Nova empresa, no topo do painel do menu.',
      'Digite o nome e, se quiser, o CNPJ.',
      'Clique em Criar empresa. Ela nasce com o atendimento pelo WhatsApp desligado e o sistema já troca para ela.',
      'Abra Administração > Acessos e cadastre as pessoas dessa empresa.',
    ],
    dicas: [
      'Ao trocar de empresa, a página recarrega e todas as telas passam a mostrar a empresa escolhida.',
      'Quem é cadastrado em Acessos fica na empresa que está ativa no seletor.',
      'Robô e números da empresa nova só funcionam depois de configurados em Números e Atendimento.',
    ],
  },
  {
    id: 'painel',
    titulo: 'Painel',
    rota: '/painel',
    publico: 'Gestão, marketing, financeiro e agência',
    resumo:
      'Números de mídia da Meta e do Google por período, canal, natureza (pago ou orgânico) e objetivo. Mostra o estado de cada fonte, cartões com comparação ao período anterior, evolução diária e tabela por objetivo.',
    dicas: [
      '"—" quer dizer indisponível (a fonte não fornece o número), não zero.',
      'Custo por resultado é calculado dentro de cada objetivo; objetivos diferentes nunca são somados.',
      'Pago e orgânico ficam sempre separados.',
    ],
  },
  {
    id: 'crm',
    titulo: 'CRM',
    rota: '/leads',
    publico: 'Vendedor (só a carteira dele) e gestão (todos); quem vê o painel pode consultar',
    resumo:
      'A base de clientes, com receita, ticket médio, taxa de conversão, pipeline e lead time no topo. Veja em Lista (ou Blocos) ou no Funil de vendas, com filtros por busca, vendedor, etapa, origem e Só quentes (nota 60+). A ficha do cliente traz origem, campanha, dados, etapa, WhatsApp, conversa e trilha de eventos.',
    passos: [
      'Para mover no funil: use as setas ← e → no cartão ou arraste para outra coluna.',
      'Ou abra o cliente, escolha a etapa em Status e clique em Salvar status.',
      'Para registrar uma venda: abra o cliente, clique em Registrar conversão, informe valor, canal e o que vendeu.',
      'Gestão, para trocar o vendedor: na ficha, em Atendimento, escolha o nome em Trocar vendedor… e clique em Trocar.',
    ],
    dicas: [
      'Descartado exige o motivo do descarte, que fica na trilha.',
      'Registrar conversão leva o cliente para Venda realizada e envia a venda para a Meta e o Google.',
      'Chamar no WhatsApp abre o seu WhatsApp com mensagem pronta, sem custo de envio.',
      'Cliente sem dono: o botão Distribuir pelo rodízio escolhe o vendedor com menos clientes em aberto.',
      'O funil mostra até 30 clientes por coluna; use a Lista com busca para os demais.',
    ],
  },
  {
    id: 'gestao-leads',
    titulo: 'Gestão de leads',
    rota: '/gestao-leads',
    publico: 'Gestão; a agência pode consultar',
    resumo:
      'Como está o dia: quantos clientes entraram, com dono, sem dono, sem contato da vendedora, conversas sem resposta e a carga de cada vendedor com vendas e valor. Escolha o período (Hoje, 7 dias, 30 dias, Este mês, Tudo) ou datas De/Até.',
    dicas: [
      '"Sem contato da vendedora" é o número mais importante: tem dono, mas ninguém falou com o cliente.',
      'Clientes sem dono não aparecem para nenhum vendedor.',
    ],
  },
  {
    id: 'esperando',
    titulo: 'Conversas esperando',
    rota: '/esperando',
    publico: 'Vendedor (os dele) e gestão (todos); Avisar vendedores: só gestão',
    resumo:
      'Clientes cuja última mensagem é deles e ninguém respondeu, em todos os números. Quem espera há mais tempo vem primeiro. Filtros por busca, vendedor, número e tempo.',
    passos: [
      'Gestão: clique em Avisar vendedores.',
      'Confira quantos avisos saem agora.',
      'Clique em Confirmar e enviar.',
    ],
    dicas: [
      'Resolvida tira o cliente da lista até ele mandar uma mensagem nova.',
      'O aviso leva ao vendedor o que o cliente falou, o resumo da IA e o link para responder.',
    ],
  },
  {
    id: 'conversas',
    titulo: 'Conversas',
    rota: '/conversas',
    publico:
      'Vendedor (número dele e, na central, os clientes dele) e gestão (todos); agência só se a gestão liberar',
    resumo:
      'O WhatsApp dentro do sistema, com abas Clientes e Equipe, busca, Só sem resposta, filtro por número e por etiqueta. Na conversa aberta: Chamar no WhatsApp, Etiquetas, recado interno e, para quem foi liberado, resposta com texto, arquivo, áudio e sugestão da IA.',
    passos: [
      'Escolha a conversa na lista da esquerda.',
      'Escreva a resposta; Enter envia e Shift+Enter quebra a linha.',
      'Use o clipe para anexar foto, vídeo, áudio ou PDF e o microfone para gravar áudio.',
      'Para deixar um bilhete ao vendedor, escreva na faixa amarela e clique em Recado.',
    ],
    dicas: [
      'O recado interno nunca vai para o cliente.',
      'A mensagem entra na fila e sai em até 1 minuto.',
      'Sugerir resposta: a IA escreve uma sugestão; revise antes, ela não decide preço.',
      'Responder pelo sistema precisa ser liberado em Administração > Quem pode responder pelo sistema.',
      'IA pausada quer dizer que alguém da equipe assumiu e o robô parou naquela conversa.',
      'Só a gestão apaga etiqueta do catálogo.',
    ],
  },
  {
    id: 'vendas-sem-valor',
    titulo: 'Vendas sem valor',
    rota: '/vendas-sem-valor',
    publico: 'Vendedor (as dele) e gestão (todas)',
    resumo:
      'Vendas registradas sem valor, agrupadas por responsável. Enquanto estiverem assim, faturamento e taxa de conversão ficam menores do que a realidade.',
    passos: [
      'Clique em Informar valor.',
      'Digite quanto foi vendido.',
      'Clique em Gravar e ir para a próxima (ou aperte Enter).',
    ],
    dicas: ['O valor entra uma vez só. Para corrigir depois, use a ficha do cliente no CRM.'],
  },
  {
    id: 'recontato',
    titulo: 'Recontato',
    rota: '/recontato',
    publico: 'Vendedor (os dele) e gestão (todos)',
    resumo:
      'Clientes da carteira que ainda não receberam nenhuma mensagem do vendedor no WhatsApp. Quem já recebeu o seu "oi" sai da lista, mesmo sem responder.',
    passos: ['Clique em Chamar no WhatsApp e mande o "oi".', 'Clique em Já chamei.'],
    dicas: [
      '"Apresentação não chegou": o aviso automático não chegou ao cliente; chame pessoalmente.',
    ],
  },
  {
    id: 'precisa-acao',
    titulo: 'Precisa de ação',
    rota: '/precisa-acao',
    publico: 'Gestão',
    resumo:
      'Duas listas: Sem atendimento no prazo (o vendedor recebeu dois avisos e o cliente segue sem resposta) e Carteira de quem saiu (clientes de quem foi suspenso, esperando a gestão escolher o novo responsável).',
    passos: [
      'Carteira de quem saiu: clique em Passar carteira no grupo da pessoa.',
      'Em Passar para, escolha a vendedora e confirme.',
      'Sem atendimento no prazo: chame o vendedor ou passe o cliente pelo CRM e clique em Resolvido.',
    ],
    dicas: [
      'Clientes de quem saiu não vão para o rodízio.',
      'A lista Sem atendimento no prazo só aparece com o aviso ligado na Administração.',
    ],
  },
  {
    id: 'rotas-captura',
    titulo: 'Rotas de captura',
    rota: '/rotas-captura',
    publico: 'Gestão e marketing marcam conferências; agência só vê',
    resumo:
      'Por onde os clientes chegam (Anúncios Meta, Anúncios Google, Site, WhatsApp direto, Instagram orgânico) e se origem, campanha e vendas estão sendo registradas. Cada rota fica verde, amarela ou vermelha, com a ação sugerida. O sistema confere sozinho todo dia às 06:30, olhando os últimos 7 dias.',
    passos: [
      'Para uma conferência manual, clique em Marcar conferido.',
      'Escreva uma observação, se quiser.',
      'Clique em Confirmar.',
    ],
    dicas: [
      'O sistema nunca adivinha a origem: sem registro, o cliente conta como origem não registrada.',
      'Use o Gerador de link com UTM, no fim da tela, para montar os links dos anúncios, do site e do WhatsApp.',
    ],
  },
  {
    id: 'utm',
    titulo: 'Gerador de link com UTM',
    rota: '/rotas-captura',
    publico: 'Gestão e marketing (fica em Marketing > Rotas de captura)',
    resumo:
      'Monta o link do site ou da página de captura com os parâmetros utm_ e o link do WhatsApp (wa.me) com uma mensagem pronta que leva o link da campanha. Quando o cliente manda essa mensagem, o sistema grava no cliente de qual campanha ele veio.',
    passos: [
      'Abra Marketing > Rotas de captura e desça até o gerador.',
      'Preencha a página de destino, de onde vem, o nome da campanha e, se quiser, o anúncio.',
      'Copie o link do site e use no anúncio, no post ou na bio.',
      'Informe o WhatsApp que recebe, copie o link do WhatsApp e use no botão de WhatsApp do site e dos anúncios do Google.',
    ],
    dicas: [
      'Sem nome de campanha, o cliente chega sem campanha.',
      'Anúncio da Meta com botão de WhatsApp já traz a campanha sozinho.',
      'O sistema lê as mensagens a cada 10 minutos e mostra a campanha no CRM.',
      'Origem que veio do anúncio da Meta, da carteira ou de importação não é trocada.',
    ],
  },
  {
    id: 'conversoes',
    titulo: 'Conversões',
    publico: 'Gestão',
    resumo:
      'Cada venda que foi (ou tentou ir) para a Meta e para o Google: enviadas, aceitas, com erro e pendentes, e por venda o estado, a data e a resposta de cada plataforma. A tela abre pelo endereço https://sistema-marketing-1f51e.goskip.app/conversoes.',
    dicas: [
      'Reenviar aparece quando a Meta recusou a venda; a mesma venda volta à fila e não é contada duas vezes.',
      'Venda sem identificador do clique do Google nem telefone não é aceita pelo Google.',
    ],
  },
  {
    id: 'criterios',
    titulo: 'Critérios',
    rota: '/criterios',
    publico: 'Marketing e gestão; aprovar exige a permissão de aprovar critérios',
    resumo:
      'Define quando o sistema avisa que um número de marketing subiu ou caiu demais: métrica, fonte, alta ou queda, limiar em %, base mínima e calendário mensal ou quinzenal.',
    passos: [
      'Preencha o Novo critério e clique em Salvar rascunho.',
      'Outra pessoa revisa e clica em Aprovar.',
      'Para tirar de uso, clique em Arquivar.',
    ],
    dicas: ['Quem criou não aprova o próprio critério.', 'Só critérios aprovados geram alerta.'],
  },
  {
    id: 'alertas',
    titulo: 'Alertas',
    rota: '/alertas',
    publico: 'Marketing, agência e gestão veem; quem gerencia alertas trabalha neles',
    resumo:
      'Fila dos avisos de alta ou queda nos números de marketing, gerados pelos critérios aprovados. Conferidos todo dia às 06:15.',
    passos: [
      'Clique em Iniciar análise.',
      'Registre a decisão vinculada (cadastrada em Decisões).',
      'Encerre com a justificativa, que fica no histórico.',
    ],
  },
  {
    id: 'concorrentes',
    titulo: 'Concorrentes',
    rota: '/concorrentes',
    publico: 'Marketing e gestão',
    resumo:
      'Concorrentes acompanhados com canais e links, observações da equipe e o parecer comparativo da IA a cada quinzena fechada, em rascunho para revisão.',
    passos: [
      'Clique em Cadastrar concorrente e informe nome e links.',
      'Em Observações da equipe, registre o que viu, onde viu e o que podemos testar.',
      'Para um parecer fora da quinzena, clique em Gerar parecer agora (no máximo um por dia).',
      'Quem revisa escreve um comentário e clica em Marcar como revisado ou Descartar.',
    ],
    dicas: ['Não há monitoramento contínuo nem coleta automática dos sites dos concorrentes.'],
  },
  {
    id: 'analises',
    titulo: 'Análises',
    rota: '/analises',
    publico: 'Marketing e gestão',
    resumo:
      'Diagnósticos e pareceres da IA sobre períodos fechados, com a evidência citada, e as execuções da rotina quinzenal com o veredito de quem revisa.',
    passos: [
      'Filtre por tipo e por campanha.',
      'Clique em Solicitar análise para pedir um diagnóstico do período.',
      'Use Registrar decisão a partir desta análise para levar a análise para Decisões.',
    ],
    dicas: [
      'A IA só grava fatos dos dados do sistema; ela não recomenda mudar campanha, orçamento ou criativo.',
      'Pedido repetido para o mesmo período não é duplicado.',
    ],
  },
  {
    id: 'saude-canal',
    titulo: 'Saúde do canal',
    rota: '/saude-canal',
    publico: 'Quem vê o painel',
    resumo:
      'Mostra se a ligação entre o assistente de IA (Maestro) e o sistema está funcionando: configuração, recusas nas últimas 24 horas, ciclos sem consumo e último consumo.',
    dicas: ['Três ou mais ciclos sem consumo pedem conferência do canal.'],
  },
  {
    id: 'decisoes',
    titulo: 'Decisões',
    rota: '/decisoes',
    publico: 'Quem tem acesso a decisões; registrar exige a permissão de gerir decisões',
    resumo:
      'Registro do que foi decidido e por quê, com responsável e data de revisão obrigatórios.',
    passos: [
      'Preencha título, justificativa, ação planejada, responsável e data de revisão.',
      'Clique em Registrar decisão.',
      'Na data de revisão, escreva o resultado e clique em Encerrar.',
    ],
  },
  {
    id: 'relatorios',
    titulo: 'Relatórios',
    rota: '/relatorios',
    publico:
      'Marketing, financeiro e gestão; gerar e republicar exige a permissão de aprovar relatórios',
    resumo:
      'Relatório executivo de uma quinzena fechada: cobertura por fonte, comparação com a quinzena anterior, indicadores pago e orgânico por objetivo e decisões em aberto. O resumo da IA, quando existe, passa por revisão.',
    passos: [
      'Escolha a quinzena e clique em Gerar relatório.',
      'Clique em Ver prévia para conferir.',
      'Para atualizar, use Republicar relatório e informe o motivo.',
    ],
    dicas: ['Republicar cria uma revisão nova; a anterior continua guardada.'],
  },
  {
    id: 'caixa',
    titulo: 'Caixa',
    rota: '/caixa',
    publico: 'Quem recebe relatórios (cada pessoa vê só a sua caixa)',
    resumo:
      'Relatórios entregues para você e lembretes de decisões com revisão vencida. Quem revisa o resumo da IA aprova, edita ou rejeita com nota.',
    passos: ['Clique em Ver relatório.', 'Depois de ler, clique em Marcar como lida.'],
  },
  {
    id: 'whatsapp-avisos',
    titulo: 'WhatsApp e avisos',
    publico: 'Todos; configurar: gestão',
    resumo:
      'A central é o número principal: o robô responde nela e é dela que saem os avisos aos vendedores. Cada vendedor tem o seu número ligado ao sistema. Cliente sem dono vai para o vendedor com menos clientes em aberto (rodízio); cliente com dono continua com ele (carteira); clientes de quem saiu vão para Precisa de ação.',
    dicas: [
      'Janela de 24 horas: a Meta só aceita mensagem livre para quem falou com a empresa nas últimas 24 horas; fora disso, só modelo aprovado.',
      'A central avisa o vendedor com modelo aprovado pela Meta, e o vendedor não precisa mandar "bom dia" todo dia.',
      'Enquanto o modelo não estiver aprovado, a mensagem do vendedor para a central abre a janela e solta os avisos guardados (os mais recentes, um por cliente).',
      'Cliente que responde na central em vez do número do vendedor gera aviso ao vendedor (no máximo 1 a cada 15 minutos).',
      'Conversas da noite ganham vendedor no primeiro minuto do dia útil; mensagens com mais de 7 dias não são distribuídas.',
      'O robô para de responder quando alguém da equipe responde pelo celular do número.',
    ],
  },
  {
    id: 'numeros',
    titulo: 'Números',
    rota: '/numeros',
    publico: 'Gestão',
    resumo:
      'Números de WhatsApp conectados (central e vendedores): se estão recebendo, a última mensagem, o último estado da conexão e se a chave está configurada.',
    dicas: [
      'A tela só mostra; conectar ou trocar número é feito pelo consultor com o provedor.',
      'Conexão desativada quer dizer que o número não está sendo lido.',
    ],
  },
  {
    id: 'atendimento',
    titulo: 'Atendimento (robô)',
    rota: '/atendimento',
    publico: 'Gestão (permissão de configurar o atendimento automático)',
    resumo:
      'Configura o robô da central: liga e desliga, horário, textos de cada etapa, perguntas frequentes, palavras que o robô reconhece, números da equipe, histórico de versões, últimas respostas e campanhas de promoção (aba Automações).',
    passos: [
      'Use o botão Robô ligado / Robô desligado para mudar na hora.',
      'Edite as abas Horário, Textos, Perguntas frequentes ou Palavras.',
      'Clique em Salvar alterações; cada salvamento vira uma versão nova.',
      'Para voltar atrás, abra Histórico e clique em Voltar para esta.',
    ],
    dicas: [
      'Cadastre em Números da equipe o celular de todos que conversam com os números da empresa; o robô nunca responde esses números.',
      'Na transferência, {nome} e {numero} viram o nome e o número do vendedor.',
      'Texto apagado volta ao padrão.',
      'Automações: crie o rascunho, veja a prévia (quem fica de fora e por quê), aprove; limite de 200 mensagens por dia por número, 20 por hora.',
    ],
  },
  {
    id: 'acessos',
    titulo: 'Acessos',
    rota: '/acessos',
    publico: 'Gestão',
    resumo:
      'Quem é quem (cargo, carteira, números, módulos), quem cuida de cada número e o histórico de mudanças. Cadastra pessoas, muda acessos, redefine senha e suspende quem sai.',
    passos: [
      'Para cadastrar: clique em + Nova pessoa, preencha nome, e-mail e cargo e clique em Cadastrar.',
      'Passe para a pessoa o e-mail e a senha provisória que aparecem (vale 72 horas).',
      'Para mudar acesso: clique em Editar, marque as permissões e clique em Salvar acesso.',
      'Para quem sai: clique em Suspender e confirme; depois passe a carteira em Precisa de ação.',
    ],
    dicas: [
      'A pessoa é cadastrada na empresa ativa no seletor.',
      'O que for marcado em Editar é exatamente o que a pessoa vê no menu, a partir do próximo acesso.',
      'Suspender bloqueia o login na hora e não apaga nada; os clientes vão para Precisa de ação.',
      'Ninguém muda o próprio acesso, e a empresa nunca fica sem alguém que gerencie acessos.',
      'Só os donos mexem na senha ou no acesso de outro dono.',
    ],
  },
  {
    id: 'admin',
    titulo: 'Administração',
    rota: '/admin',
    publico: 'Gestão',
    resumo:
      'Ajustes gerais, cada um salvo como versão com autor: agência ler conversas, aviso quando o vendedor não atende, e-mail de lead novo, resumo no WhatsApp, quem pode responder pelo sistema, apresentação automática do vendedor e Conexão MCP.',
    passos: [
      'Ligue ou desligue o ajuste desejado e preencha os campos.',
      'Clique em Salvar como versão nova.',
      'Para desfazer, clique em Voltar para esta numa versão anterior.',
    ],
    dicas: [
      'Agência ler conversas, aviso escalonado, resumo e apresentação automática nascem desligados.',
      'A apresentação automática exige modelo aprovado na Meta.',
    ],
  },
  {
    id: 'mcp',
    titulo: 'Conexão MCP',
    rota: '/admin',
    publico: 'Donos e gestão (fica em Administração)',
    resumo:
      'Gera um token pessoal para um assistente de IA (por exemplo, o Maestro) operar o sistema pelo endereço https://sistema-marketing-1f51e.goskip.app/backend/v1/mcp. O assistente lista e abre clientes, muda etapa, próximo contato e observações, lista conversas e mensagens, lista o que precisa de ação, vendedores e empresas, vê o resumo de métricas e responde conversas só se a pessoa do token pode responder pelo sistema.',
    passos: [
      'Abra Administração e vá até Conexão MCP.',
      'Dê um nome ao token, clique em Gerar token e copie na hora.',
      'No assistente, configure o endereço https://sistema-marketing-1f51e.goskip.app/backend/v1/mcp e o token (cabeçalho Authorization: Bearer).',
      'Para cortar o acesso, clique em Revogar.',
    ],
    dicas: [
      'O token age com as mesmas permissões e a mesma empresa da pessoa que o gerou.',
      'Trate o token como senha; se vazar, revogue e gere outro.',
    ],
  },
  {
    id: 'ajuda',
    titulo: 'Ajuda e tour guiado',
    publico: 'Todos',
    resumo:
      'Esta tela: o manual do sistema por área, com quem pode usar cada tela e o passo a passo. Daqui também se refaz o tour guiado, que aparece sozinho no primeiro acesso.',
  },
  {
    id: 'faq',
    titulo: 'Perguntas frequentes',
    publico: 'Todos',
    resumo: 'Respostas rápidas para as dúvidas mais comuns.',
    dicas: [
      'Não vejo uma tela: o menu mostra só o que o seu acesso permite; peça para a gestão conferir em Acessos.',
      'Esqueci a senha: a gestão redefine em Acessos > Editar > Redefinir senha.',
      'Um cliente não aparece para mim: vendedor vê só a própria carteira; a gestão pode passar o cliente para você.',
      'O aviso da central não chegou: confira com a gestão se o número do vendedor está ativo em Números.',
      'Erro de janela de 24 horas ao responder: use Chamar no WhatsApp e fale pelo celular.',
      'Não aparece o campo de resposta em Conversas: a gestão libera em Administração > Quem pode responder pelo sistema.',
      'O robô respondeu alguém da equipe: cadastre o celular em Atendimento > Números da equipe.',
      'Alguém saiu: Suspender em Acessos e depois Passar carteira em Precisa de ação.',
      'De qual campanha veio o cliente: veja Origem e Campanha na ficha do CRM.',
      '"—" no painel quer dizer dado indisponível, não zero.',
      'Venda fora do faturamento: confira Vendas sem valor.',
      'Empresa nova sem robô: ela nasce com o atendimento desligado; configure Números e Atendimento.',
      'Token MCP vazou: revogue em Administração > Conexão MCP e gere outro.',
    ],
  },
]
