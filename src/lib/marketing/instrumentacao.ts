/**
 * Rotas de captura — checklist de UTM e pixel (SPEC-4-005, 23/11).
 * Leitura: GET /backend/v1/instrumentacao/rotas (read_metrics; a agência só vê).
 * Marcação manual: POST /backend/v1/instrumentacao/rotas/conferir (manage_criteria).
 */
import pb from '@/lib/pocketbase/client'

export type EstadoRota = 'verde' | 'amarelo' | 'vermelho' | string

export interface MotivoRota {
  nivel: 'vermelho' | 'amarelo' | string
  texto: string
  acao: string
}

export interface ItemManual {
  item: string
  nome: string
  conferido_por: string
  conferido_por_nome: string
  conferido_em: string
  nota: string
}

export interface RotaCaptura {
  rota: string
  nome: string
  estado: EstadoRota
  motivos: MotivoRota[]
  acao_sugerida: string
  leads_7d: number
  leads_com_campanha: number
  pct_campanha: number
  conversoes_30d: number
  confere_campanha: boolean
  confere_conversao: boolean
  calculado: boolean
  calculado_em: string
  vermelho_desde: string
  itens_manuais: ItemManual[]
}

export interface RotasResposta {
  calculado_em: string
  ultima_falha_em: string
  falhou_depois_do_calculo: boolean
  desatualizado: boolean
  geral: {
    leads_7d: number
    leads_com_origem: number
    sem_origem: number
    sem_rota: number
    pct_origem: number
  }
  rotas: RotaCaptura[]
  padrao_utm: { campo: string; valores: string }[]
  pode_marcar: boolean
}

function mensagemErro(e: unknown): string {
  const err = e as {
    response?: { data?: { erro?: string } }
    data?: { erro?: string }
    status?: number
    message?: string
  }
  const corpo = err?.response?.data ?? err?.data
  if (corpo && typeof corpo === 'object' && corpo.erro) return String(corpo.erro)
  if (err?.status === 403) return 'Sem permissão para esta ação.'
  return 'Não foi possível falar com o servidor. Tente de novo.'
}

export async function listarRotas(): Promise<RotasResposta> {
  try {
    return (await pb.send('/backend/v1/instrumentacao/rotas', { method: 'GET' })) as RotasResposta
  } catch (e) {
    throw new Error(mensagemErro(e))
  }
}

export async function marcarConferido(dados: {
  rota: string
  item: string
  nota?: string
}): Promise<RotaCaptura> {
  try {
    const r = await pb.send('/backend/v1/instrumentacao/rotas/conferir', {
      method: 'POST',
      body: dados,
    })
    return (r as { rota: RotaCaptura }).rota
  } catch (e) {
    throw new Error(mensagemErro(e))
  }
}
