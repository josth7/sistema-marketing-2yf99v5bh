import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/**
 * Tour guiado (02/12/2026, consultor).
 *
 * Aparece sozinho no primeiro acesso de cada pessoa (marca no navegador) e pode
 * ser refeito pela tela Ajuda (evento `tour:abrir`). Os passos saem do menu que
 * a pessoa realmente tem: vendedor vê o tour de vendedor, gestão vê o de gestão.
 */
type ItemMenu = { para: string; rotulo: string }
type Passo = { titulo: string; texto: string; para?: string }

const PASSOS_POR_ROTA: { para: string; titulo: string; texto: string }[] = [
  {
    para: '/conversas',
    titulo: 'Conversas',
    texto:
      'O WhatsApp dentro do sistema. Aqui você vê os clientes, responde (se a gestão liberou), deixa recados internos e coloca etiquetas para não perder nenhuma conversa.',
  },
  {
    para: '/esperando',
    titulo: 'Conversas esperando',
    texto:
      'Quem falou por último foi o cliente e ninguém respondeu. Comece o dia por aqui: quem espera há mais tempo vem primeiro.',
  },
  {
    para: '/leads',
    titulo: 'CRM',
    texto:
      'Todos os seus clientes e o funil de vendas. Mova o cliente de etapa, registre a venda com o valor e veja de onde ele veio.',
  },
  {
    para: '/recontato',
    titulo: 'Recontato',
    texto:
      'Clientes da sua carteira que ainda não receberam o seu "oi". Chame e marque como feito.',
  },
  {
    para: '/gestao-leads',
    titulo: 'Gestão de leads',
    texto:
      'O retrato do dia: quantos clientes entraram, quem está sem dono, sem contato e a carga de cada vendedor.',
  },
  {
    para: '/precisa-acao',
    titulo: 'Precisa de ação',
    texto:
      'Clientes parados que pedem uma decisão da gestão: sem atendimento no prazo e carteira de quem saiu.',
  },
  {
    para: '/painel',
    titulo: 'Painel de marketing',
    texto: 'Investimento, resultados e custo dos anúncios da Meta e do Google, por período.',
  },
  {
    para: '/rotas-captura',
    titulo: 'Rotas de captura e UTM',
    texto:
      'Mostra se cada canal registra origem e campanha. No fim da tela fica o gerador de link com UTM para os anúncios, o site e o WhatsApp.',
  },
  {
    para: '/acessos',
    titulo: 'Acessos',
    texto: 'Cadastre pessoas, defina o que cada uma vê, redefina senhas e suspenda quem sai.',
  },
  {
    para: '/admin',
    titulo: 'Administração',
    texto:
      'Avisos, resumo no WhatsApp, quem responde pelo sistema e a Conexão MCP para um assistente de IA operar o sistema.',
  },
]

export function TourGuiado({
  userId,
  nome,
  menu,
}: {
  userId: string
  nome: string
  menu: ItemMenu[]
}) {
  const navegar = useNavigate()
  const chave = 'tour_v1_' + userId
  const [aberto, setAberto] = useState(false)
  const [i, setI] = useState(0)

  const passos: Passo[] = useMemo(() => {
    const rotas = menu.map((m) => m.para)
    const lista: Passo[] = [
      {
        titulo: 'Bem-vindo' + (nome ? ', ' + nome.split(' ')[0] : '') + '!',
        texto:
          'Em um minuto você conhece as partes do sistema que vai usar. Dá para pular e refazer quando quiser, pela tela Ajuda.',
      },
      {
        titulo: 'O menu',
        texto:
          'À esquerda ficam os grupos (Visão geral, Vendas, Marketing, Administração). Clique num ícone para ver as telas do grupo. Você só vê o que o seu acesso permite.',
      },
    ]
    for (const p of PASSOS_POR_ROTA) {
      if (rotas.includes(p.para) && lista.length < 8) lista.push({ ...p })
    }
    lista.push({
      titulo: 'Pronto!',
      texto:
        'Troque a sua senha em Minha senha se ainda não trocou. Qualquer dúvida, a tela Ajuda tem o passo a passo de cada parte.',
      para: '/ajuda',
    })
    return lista
  }, [menu, nome])

  useEffect(() => {
    try {
      if (!localStorage.getItem(chave)) setAberto(true)
    } catch {
      /* sem armazenamento: não abre sozinho */
    }
    const abrir = () => {
      setI(0)
      setAberto(true)
    }
    window.addEventListener('tour:abrir', abrir)
    return () => window.removeEventListener('tour:abrir', abrir)
  }, [chave])

  const fechar = () => {
    try {
      localStorage.setItem(chave, new Date().toISOString())
    } catch {
      /* ignore */
    }
    setAberto(false)
  }

  if (passos.length === 0) return null
  const p = passos[Math.min(i, passos.length - 1)]
  const ultimo = i >= passos.length - 1

  return (
    <Dialog open={aberto} onOpenChange={(v) => (v ? setAberto(true) : fechar())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{p.titulo}</DialogTitle>
        </DialogHeader>
        <p className="text-sm leading-relaxed">{p.texto}</p>
        <div className="flex items-center justify-between gap-2 pt-2">
          <span className="text-xs text-muted-foreground">
            {i + 1} de {passos.length}
          </span>
          <div className="flex flex-wrap justify-end gap-2">
            {p.para && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (p.para) navegar(p.para)
                  if (ultimo) fechar()
                }}
              >
                Abrir esta tela
              </Button>
            )}
            {!ultimo && (
              <Button variant="ghost" size="sm" onClick={fechar}>
                Pular
              </Button>
            )}
            {i > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setI(i - 1)}>
                Voltar
              </Button>
            )}
            <Button size="sm" onClick={() => (ultimo ? fechar() : setI(i + 1))}>
              {ultimo ? 'Concluir' : 'Próximo'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
