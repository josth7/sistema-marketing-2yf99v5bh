/**
 * Serviço de concorrentes (fase 4, card 4) — observações manuais.
 * SPEC-4-004 (23/11): cadastro de concorrentes com links e parecer comparativo da IA.
 */
import pb from '@/lib/pocketbase/client'

export interface ObsConcorrente {
  id: string
  concorrente: string
  data_obs: string
  tipo: 'preco' | 'lancamento' | 'promocao' | 'produto' | 'outro'
  texto: string
  canal_visto: string
  user_id: string
  criado_em: string
}

export interface Concorrente {
  id: string
  nome: string
  site: string
  instagram: string
  facebook: string
  biblioteca_anuncios_url: string
  observacao: string
  ativo: boolean
  criado_em: string
  ultima_obs: { data: string; tipo: string; texto: string; canal_visto: string } | null
}

export interface FonteParecer {
  tipo: string
  ref: string
  acessado_em: string
  acessivel: boolean
}

export interface SecaoParecer {
  texto: string
  fontes: string[]
}

export interface Parecer {
  id: string
  evento_id: string
  periodo_inicio: string
  periodo_fim: string
  secoes: Partial<
    Record<'posicionamento' | 'oferta' | 'criativos' | 'preco' | 'testar', SecaoParecer>
  >
  fontes: FonteParecer[]
  modelo: string
  status: 'rascunho' | 'revisado' | 'descartado' | string
  rotulo: string
  gerado_em: string
  revisor_id: string
  revisor_nome: string
  revisado_em: string
  comentario_revisao: string
}

export interface PareceresResposta {
  total_concorrentes_ativos: number
  mensagem_vazio: string
  ja_gerado_hoje: boolean
  ultimo_evento: {
    id: string
    estado: string
    origem: string
    periodo_inicio: string
    periodo_fim: string
    criado_em: string
    ultimo_erro: string
  } | null
  aviso_falha: string
  itens: Parecer[]
}

export const TEXTO_SEM_CONCORRENTE = 'Cadastre ao menos um concorrente para a IA gerar o parecer'
export const ROTULO_IA = 'Gerado por IA — validar antes de decidir'

function mensagemErro(e: unknown): string {
  const err = e as {
    response?: { data?: { erro?: string; detalhe?: string; campos?: Record<string, string> } }
    data?: { erro?: string; detalhe?: string; campos?: Record<string, string> }
    message?: string
  }
  const corpo = err?.response?.data ?? err?.data
  if (corpo && typeof corpo === 'object' && 'erro' in (corpo as Record<string, unknown>)) {
    const c = corpo as { erro: string; detalhe?: string; campos?: Record<string, string> }
    const campos =
      c.campos && typeof c.campos === 'object'
        ? Object.entries(c.campos)
            .map(([k, v]) => `${k}: ${v}`)
            .join('; ')
        : ''
    const base = c.detalhe ? `${c.erro} — ${c.detalhe}` : c.erro
    return campos ? `${base} (${campos})` : base
  }
  if (typeof corpo === 'string') return corpo
  return err?.message || 'não foi possível completar a operação'
}

export const TIPOS_OBS = [
  { valor: 'preco', rotulo: 'Preço' },
  { valor: 'lancamento', rotulo: 'Lançamento' },
  { valor: 'promocao', rotulo: 'Promoção' },
  { valor: 'produto', rotulo: 'Produto' },
  { valor: 'outro', rotulo: 'Outro' },
] as const

export const CONCORRENTES_FIXOS = [
  'Van De Velde',
  'Ferrante',
  'Kixiki',
  'Web Cadeiras',
  'SB Móveis',
] as const

export async function listarObs(): Promise<ObsConcorrente[]> {
  try {
    const r = await pb.send('/backend/v1/concorrentes/obs', { method: 'GET' })
    return (r as { ok: boolean; itens: ObsConcorrente[] }).itens || []
  } catch (e) {
    throw new Error(mensagemErro(e))
  }
}

export async function criarObs(dados: {
  concorrente: string
  tipo?: string
  texto?: string
  canal_visto?: string
  data_obs?: string
}): Promise<{ id: string }> {
  try {
    const r = await pb.send('/backend/v1/concorrentes/obs', { method: 'POST', body: dados })
    return r as { id: string }
  } catch (e) {
    throw new Error(mensagemErro(e))
  }
}

export type DadosConcorrente = {
  nome?: string
  site?: string
  instagram?: string
  facebook?: string
  biblioteca_anuncios_url?: string
  observacao?: string
  ativo?: boolean
}

export async function listarConcorrentes(): Promise<Concorrente[]> {
  try {
    const r = await pb.send('/backend/v1/concorrentes', { method: 'GET' })
    return (r as { itens: Concorrente[] }).itens || []
  } catch (e) {
    throw new Error(mensagemErro(e))
  }
}

export async function criarConcorrente(dados: DadosConcorrente): Promise<{ id: string }> {
  try {
    return (await pb.send('/backend/v1/concorrentes', { method: 'POST', body: dados })) as {
      id: string
    }
  } catch (e) {
    throw new Error(mensagemErro(e))
  }
}

export async function editarConcorrente(id: string, dados: DadosConcorrente): Promise<void> {
  try {
    await pb.send('/backend/v1/concorrentes/' + encodeURIComponent(id), {
      method: 'PATCH',
      body: dados,
    })
  } catch (e) {
    throw new Error(mensagemErro(e))
  }
}

export async function listarPareceres(): Promise<PareceresResposta> {
  try {
    return (await pb.send('/backend/v1/concorrentes/pareceres', {
      method: 'GET',
    })) as PareceresResposta
  } catch (e) {
    throw new Error(mensagemErro(e))
  }
}

export async function gerarParecer(): Promise<{ evento_id: string }> {
  try {
    return (await pb.send('/backend/v1/concorrentes/pareceres/gerar', {
      method: 'POST',
      body: {},
    })) as { evento_id: string }
  } catch (e) {
    throw new Error(mensagemErro(e))
  }
}

export async function revisarParecer(
  id: string,
  status: 'revisado' | 'descartado',
  comentario: string,
): Promise<void> {
  try {
    await pb.send('/backend/v1/concorrentes/pareceres/' + encodeURIComponent(id) + '/revisar', {
      method: 'POST',
      body: { status, comentario },
    })
  } catch (e) {
    throw new Error(mensagemErro(e))
  }
}
