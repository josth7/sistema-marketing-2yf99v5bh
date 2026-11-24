import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Lock, Rocket } from 'lucide-react'
import type { Sessao } from '@/App'
import { Cartao } from '@/components/base/visual'
import pb from '@/lib/pocketbase/client'

/**
 * SPEC-5-002 (24/11) — primeira tela do José: cinco indicadores do negócio no
 * topo, só para o dono (escopo `*`) e a gestão. Quem decide é o servidor:
 * GET /backend/v1/executivo/resumo devolve 403 para os demais cargos e, nesse
 * caso, o bloco simplesmente não aparece. O resto da tela não muda.
 */
type Periodo = { inicio: string; fim: string; dias: number }
type Cobertura = { parcial: boolean; texto: string | null }
type ResumoExecutivo = {
  ok: boolean
  periodo: { tipo: 'quinzena' | 'mes'; atual: Periodo; anterior: Periodo }
  indicadores: {
    investimento: {
      atual: number | null
      anterior: number | null
      variacao: number | null
      cobertura: { atual: Cobertura; anterior: Cobertura }
    }
    leads: { rotulo: string; atual: number; anterior: number; variacao: number | null }
    custo_por_lead: {
      atual: number | null
      anterior: number | null
      variacao: number | null
      texto: string | null
    }
    vendas: {
      atual: { quantidade: number; valor: number }
      anterior: { quantidade: number; valor: number }
      variacao: { quantidade: number; valor: number | null }
      texto: string | null
    }
    retorno: {
      atual: number | null
      anterior: number | null
      variacao: number | null
      nota: string
    }
  }
}

const moeda = (v: number | null) =>
  v === null
    ? 'sem dado'
    : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 2 })
const dataCurta = (iso: string) => iso.slice(8, 10) + '/' + iso.slice(5, 7)
const variacaoPct = (v: number | null, nome: string) =>
  v === null
    ? 'sem base de comparação'
    : (v > 0 ? '+' : v < 0 ? '−' : '') +
      Math.abs(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) +
      '% que ' +
      nome

function CartaoIndicador({
  rotulo,
  valor,
  variacao,
  apoio,
  aviso,
}: {
  rotulo: string
  valor: string
  variacao: string
  apoio?: string | null
  aviso?: string | null
}) {
  return (
    <div className="rounded-cartao border border-border bg-card p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{rotulo}</p>
      <p className="mt-1 text-xl font-semibold tracking-tight">{valor}</p>
      <p className="mt-1 text-xs text-muted-foreground">{variacao}</p>
      {apoio && <p className="mt-1 text-xs text-muted-foreground">{apoio}</p>}
      {aviso && (
        <p className="mt-2 rounded-md bg-[hsl(var(--warn))]/10 px-2 py-1 text-xs text-foreground">
          {aviso}
        </p>
      )}
    </div>
  )
}

function BlocoExecutivo() {
  const [periodo, setPeriodo] = useState<'quinzena' | 'mes'>('quinzena')
  const [dados, setDados] = useState<ResumoExecutivo | null>(null)
  const [semAcesso, setSemAcesso] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    setErro(null)
    pb.send('/backend/v1/executivo/resumo?periodo=' + periodo, { method: 'GET' })
      .then((r) => {
        if (vivo) setDados(r as ResumoExecutivo)
      })
      .catch((e: { status?: number }) => {
        if (!vivo) return
        if (e?.status === 403 || e?.status === 401) setSemAcesso(true)
        else setErro('Não consegui carregar os indicadores agora.')
      })
    return () => {
      vivo = false
    }
  }, [periodo])

  if (semAcesso) return null
  if (!dados && !erro) return null

  const nomeAnterior = periodo === 'mes' ? 'o mês anterior' : 'a quinzena anterior'
  const seletor = (
    <div
      className="flex rounded-full border border-border p-0.5 text-xs"
      role="group"
      aria-label="Período"
    >
      {(['quinzena', 'mes'] as const).map((p) => (
        <button
          key={p}
          type="button"
          onClick={() => setPeriodo(p)}
          className={
            'rounded-full px-3 py-1 ' +
            (periodo === p ? 'bg-foreground text-background' : 'text-muted-foreground')
          }
          aria-pressed={periodo === p}
        >
          {p === 'mes' ? 'Mês' : 'Quinzena'}
        </button>
      ))}
    </div>
  )

  if (!dados) {
    return (
      <Cartao titulo="Indicadores do negócio" acao={seletor}>
        <p className="text-sm text-muted-foreground">{erro}</p>
      </Cartao>
    )
  }

  const { indicadores: ind, periodo: per } = dados
  const v = ind.vendas
  const dq = v.variacao.quantidade
  return (
    <Cartao titulo="Indicadores do negócio" acao={seletor}>
      <p className="-mt-2 mb-4 text-xs text-muted-foreground">
        {dataCurta(per.atual.inicio)} a {dataCurta(per.atual.fim)} comparado com{' '}
        {dataCurta(per.anterior.inicio)} a {dataCurta(per.anterior.fim)}
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <CartaoIndicador
          rotulo="Investimento"
          valor={moeda(ind.investimento.atual)}
          variacao={variacaoPct(ind.investimento.variacao, nomeAnterior)}
          apoio="Meta + Google, só mídia paga"
          aviso={ind.investimento.cobertura.atual.texto}
        />
        <CartaoIndicador
          rotulo={ind.leads.rotulo || 'Leads que chegaram'}
          valor={ind.leads.atual.toLocaleString('pt-BR')}
          variacao={variacaoPct(ind.leads.variacao, nomeAnterior)}
        />
        <CartaoIndicador
          rotulo="Custo por lead"
          valor={ind.custo_por_lead.texto || moeda(ind.custo_por_lead.atual)}
          variacao={variacaoPct(ind.custo_por_lead.variacao, nomeAnterior)}
        />
        <CartaoIndicador
          rotulo="Vendas"
          valor={
            v.texto || v.atual.quantidade.toLocaleString('pt-BR') + ' · ' + moeda(v.atual.valor)
          }
          variacao={
            (dq > 0 ? '+' + dq : dq < 0 ? '−' + Math.abs(dq) : 'mesma quantidade') +
            (dq !== 0 ? (Math.abs(dq) === 1 ? ' venda' : ' vendas') : '') +
            (periodo === 'mes' ? ' em relação ao mês anterior' : ' em relação à quinzena anterior')
          }
        />
        <CartaoIndicador
          rotulo="Retorno"
          valor={
            ind.retorno.atual === null
              ? '—'
              : ind.retorno.atual.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' vezes'
          }
          variacao={variacaoPct(ind.retorno.variacao, nomeAnterior)}
          apoio={ind.retorno.nota}
        />
      </div>
    </Cartao>
  )
}

/**
 * Página inicial — depois do login (30/10).
 *
 * Antes esta tela era pública e dizia "dados demonstrativos", o que aparecia
 * para quem ainda nem tinha entrado. Agora ela só existe atrás do login e
 * mostra o que aquela pessoa realmente pode abrir, vindo dos grants dela.
 *
 * Sem permissão nenhuma de leitura, a tela diz isso com clareza em vez de
 * oferecer um botão que vai dar erro.
 *
 * SPEC-3-018 / CA-3-123 (17/11) — VISUAL NOVO: a tela passa a usar o padrão da
 * RN-203 (cabeçalho, cartões `rounded-cartao`, ações em pílula preta, lista
 * limpa em vez de blocos centrais). MESMO conteúdo e mesmos links: nada de
 * contador, busca ou módulo que não exista hoje.
 */
export default function Index({ sessao }: { sessao: Sessao }) {
  const atalhos = sessao.menu.filter((m) => m.para !== '/minha-senha')

  return (
    <div className="flex-1 p-4 md:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* cabeçalho da tela (RN-203 item 1) */}
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">
            <h1 className="text-titulo-celular font-semibold tracking-tight md:text-titulo">
              Olá, {sessao.user.nome || sessao.user.email}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Sistema Marketing · o que você pode abrir hoje
            </p>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-foreground text-background">
            <Rocket className="h-5 w-5" aria-hidden="true" />
          </div>
        </div>

        {/* SPEC-5-002: indicadores do negócio (só dono e gestão; 403 → não aparece) */}
        <BlocoExecutivo />

        {/* aviso de senha provisória — mesmo texto e mesmo link de antes */}
        {sessao.provisoria && (
          <div className="rounded-cartao border border-[hsl(var(--warn))]/40 bg-[hsl(var(--warn))]/10 px-4 py-3 text-sm">
            <strong>Você ainda usa a senha provisória.</strong> Troque por uma senha só sua em{' '}
            <Link to="/minha-senha" className="underline">
              Minha senha
            </Link>
            .
          </div>
        )}

        {atalhos.length > 0 ? (
          <Cartao
            titulo={
              atalhos.length === 1
                ? 'Seu módulo está disponível'
                : atalhos.length + ' módulos disponíveis para você'
            }
          >
            {/* RN-203 item 7: lista limpa, sem caixa por linha */}
            <ul className="divide-y divide-border">
              {atalhos.map((m) => (
                <li key={m.para}>
                  <Link
                    to={m.para}
                    className="group flex items-center justify-between gap-3 py-3 transition-colors hover:text-foreground"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{m.rotulo}</span>
                      <span className="block text-xs text-muted-foreground">Abrir módulo</span>
                    </span>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </Cartao>
        ) : (
          <Cartao>
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Lock className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="text-base font-semibold">Sua conta não tem módulos liberados</h2>
              <p className="max-w-sm text-sm text-muted-foreground">
                Fale com a gerência para liberar o acesso que você precisa. Você já pode trocar sua
                senha em{' '}
                <Link to="/minha-senha" className="underline">
                  Minha senha
                </Link>
                .
              </p>
            </div>
          </Cartao>
        )}
      </div>
    </div>
  )
}
