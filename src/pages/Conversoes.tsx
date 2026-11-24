import { useCallback, useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import pb from '@/lib/pocketbase/client'
import { Dica, DicaNumero } from '@/components/base/dica'
import { EstadoCarregando, EstadoErro, EstadoVazio } from '@/components/base/estados'
import { CabecalhoTela } from '@/components/base/visual'
import { usePode } from '@/lib/marketing/permissoes'

/**
 * Conversões — o que foi enviado para a Meta e para o Google (CA-3-65,
 * SPEC-4-006).
 *
 * **Por que esta tela existe:** a venda fecha, a conversão entra na fila e
 * ninguém sabe se chegou. Quando falha, o anúncio segue otimizando com dado
 * errado e o dinheiro continua sendo gasto.
 *
 * **Painel por plataforma (CA-4-24):** enviadas × aceitas × com erro ×
 * pendentes, nos últimos 30 dias e no total, mais as pendências da Haisan
 * (CL-027, CL-028, token) e o aviso do critério de lead qualificado (CL-004).
 *
 * **Por venda (CA-4-23):** cliente, valor, estado na Meta e no Google, a data
 * e hora de cada envio e a **resposta resumida** de cada plataforma (já sem
 * telefone, nome ou e-mail — filtrada no servidor).
 *
 * **A regra do reenvio:** volta a MESMA conversão para a fila, com o MESMO
 * `event_id`. Assim a Meta deduplica — nunca conta a venda duas vezes. O botão
 * só aparece para quem pode gravar (manage_leads ou gestão).
 */

interface Conversao {
  id: string
  cliente: string
  valor: number
  estado_meta: string
  estado_google: string
  erro: string
  erro_legivel: string
  event_id: string
  tentativas: number
  enviado_em: string
  criado: string
  resposta_meta?: string
  meta_events_received?: number
  resposta_google?: string
  erro_google?: string
  enviado_google_em?: string
  tem_gclid?: boolean
  tem_hash_google?: boolean
}

interface Numeros {
  enviadas: number
  aceitas: number
  com_erro: number
  pendentes: number
  nao_enviaveis: number
  canceladas: number
  sem_identificador: number
  events_received: number
}

interface Resumo {
  plataformas?: {
    meta: { total: Numeros; d30: Numeros }
    google: { total: Numeros; d30: Numeros }
  }
  pendencias_haisan?: { codigo: string; plataforma: string; texto: string }[]
  criterio_lead_qualificado?: { definido: boolean; aviso: string }
}

const ROTULO: Record<string, string> = {
  pendente: 'Pendente',
  pendente_google: 'Pendente',
  enviado: 'Enviado',
  erro: 'Erro',
  cancelado: 'Cancelado',
  nao_configurado: 'Pendente',
}

function reais(v: number): string {
  const s = (v || 0).toFixed(2)
  const p = s.split('.')
  let inteiro = p[0]
  let saida = ''
  let c = 0
  for (let i = inteiro.length - 1; i >= 0; i--) {
    saida = inteiro.charAt(i) + saida
    c++
    if (c % 3 === 0 && i > 0) saida = '.' + saida
  }
  return 'R$ ' + saida + ',' + p[1]
}

function CartaoPlataforma({
  nome,
  n,
  extra,
}: {
  nome: string
  n: Numeros | undefined
  extra: string
}) {
  if (!n) return null
  return (
    <div className="min-w-[240px] flex-1 rounded-cartao border px-3 py-2 text-sm">
      <p className="font-medium">{nome}</p>
      <p className="mt-1">
        <strong>{n.enviadas}</strong> enviadas ·{' '}
        <strong className="text-emerald-700">{n.aceitas}</strong> aceitas ·{' '}
        <DicaNumero texto="A plataforma recusou o evento — o anúncio não recebeu esta venda">
          <span>
            <strong className={n.com_erro > 0 ? 'text-red-600' : ''}>{n.com_erro}</strong> com erro
          </span>
        </DicaNumero>{' '}
        · <strong>{n.pendentes}</strong> pendentes
      </p>
      {extra !== '' && <p className="mt-1 text-xs text-muted-foreground">{extra}</p>}
    </div>
  )
}

export default function Conversoes() {
  const { podeAcao } = usePode()
  const podeReenviar = podeAcao('manage_leads')
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [itens, setItens] = useState<Conversao[]>([])
  const [resumo, setResumo] = useState<Resumo | null>(null)
  const [faixa, setFaixa] = useState<'d30' | 'total'>('d30')
  const [aberta, setAberta] = useState<string>('')

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro('')
    try {
      const [r, s] = await Promise.all([
        pb.send('/backend/v1/crm/conversoes', { method: 'GET' }) as Promise<{
          ok: boolean
          itens: Conversao[]
          erro?: string
        }>,
        (pb.send('/backend/v1/crm/conversoes/resumo', { method: 'GET' }) as Promise<Resumo>).catch(
          () => null,
        ),
      ])
      if (!r.ok) {
        setErro(r.erro || 'Não consegui carregar as conversões.')
      } else {
        setItens(r.itens || [])
      }
      setResumo(s)
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e))
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    void carregar()
  }, [carregar])

  const reenviar = async (c: Conversao) => {
    setAviso('')
    try {
      await pb.send('/backend/v1/crm/conversoes/reenviar', {
        method: 'POST',
        body: JSON.stringify({ id: c.id }),
        headers: { 'Content-Type': 'application/json' },
      })
      setAviso('Voltou para a fila. O envio acontece nos próximos 5 minutos.')
      await carregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e))
    }
  }

  const meta = resumo?.plataformas?.meta[faixa]
  const google = resumo?.plataformas?.google[faixa]
  const extraMeta = meta
    ? meta.nao_enviaveis > 0
      ? meta.nao_enviaveis + ' não enviável(is) (venda com mais de 7 dias ou lead apagado)'
      : ''
    : ''
  const extraGoogle = google
    ? [
        google.sem_identificador > 0
          ? google.sem_identificador +
            ' pendente(s) sem gclid nem telefone em hash (o Google não aceita)'
          : '',
        google.canceladas > 0 ? google.canceladas + ' cancelada(s)' : '',
      ]
        .filter((x) => x !== '')
        .join(' · ')
    : ''

  return (
    <div className="space-y-4">
      <CabecalhoTela
        titulo="Conversões"
        subtitulo="Cada venda que foi (ou tentou ir) para a Meta e para o Google, com o estado, a data e a resposta de cada plataforma."
      />

      {resumo?.plataformas && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={faixa === 'd30' ? 'default' : 'outline'}
              onClick={() => setFaixa('d30')}
            >
              Últimos 30 dias
            </Button>
            <Button
              size="sm"
              variant={faixa === 'total' ? 'default' : 'outline'}
              onClick={() => setFaixa('total')}
            >
              Total
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void carregar()}>
              Atualizar
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <CartaoPlataforma nome="Meta (API de Conversões)" n={meta} extra={extraMeta} />
            <CartaoPlataforma nome="Google Ads (pelo Maestro)" n={google} extra={extraGoogle} />
          </div>
          {(resumo.pendencias_haisan || []).length > 0 && (
            <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              <p className="font-medium">Pendências da Haisan</p>
              <ul className="mt-1 list-disc pl-5">
                {(resumo.pendencias_haisan || []).map((p) => (
                  <li key={p.codigo}>{p.texto}</li>
                ))}
              </ul>
            </div>
          )}
          {resumo.criterio_lead_qualificado && !resumo.criterio_lead_qualificado.definido && (
            <p className="rounded-md border px-3 py-2 text-sm text-muted-foreground">
              {resumo.criterio_lead_qualificado.aviso} — só a venda é enviada às plataformas.
            </p>
          )}
        </div>
      )}
      {!resumo?.plataformas && !carregando && (
        <Button size="sm" variant="ghost" onClick={() => void carregar()}>
          Atualizar
        </Button>
      )}

      {aviso && (
        <div className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {aviso}
        </div>
      )}
      {erro && <EstadoErro mensagem={erro} onTentarNovamente={() => void carregar()} />}
      {carregando && <EstadoCarregando />}

      {!carregando && !erro && itens.length === 0 && (
        <EstadoVazio
          titulo="Nenhuma venda registrada ainda"
          descricao="Quando uma venda for registrada no CRM, ela aparece aqui com o estado do envio para a Meta e para o Google."
        />
      )}

      {!carregando &&
        itens.map((c) => (
          <div key={c.id} className="rounded-md border px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {c.cliente} · <span className="text-emerald-700">{reais(c.valor)}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  venda em {c.criado}
                  {c.tentativas > 0 ? ' · ' + c.tentativas + ' tentativa(s) na Meta' : ''}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Dica texto="Estado do envio para a Meta (API de Conversões)">
                  <Badge
                    variant={
                      c.estado_meta === 'enviado'
                        ? 'default'
                        : c.estado_meta === 'erro'
                          ? 'destructive'
                          : 'secondary'
                    }
                  >
                    Meta: {ROTULO[c.estado_meta] || c.estado_meta}
                  </Badge>
                </Dica>
                <Dica texto="Estado do envio para o Google (pelo Maestro)">
                  <Badge variant={c.estado_google === 'erro' ? 'destructive' : 'outline'}>
                    Google: {ROTULO[c.estado_google] || c.estado_google || 'Pendente'}
                  </Badge>
                </Dica>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setAberta(aberta === c.id ? '' : c.id)}
                >
                  {aberta === c.id ? 'Fechar' : 'Ver respostas'}
                </Button>
                {c.estado_meta === 'erro' && podeReenviar && (
                  <Button size="sm" variant="outline" onClick={() => void reenviar(c)}>
                    Reenviar
                  </Button>
                )}
              </div>
            </div>
            {c.erro_legivel !== '' && c.estado_meta === 'erro' && (
              <p className="mt-1 rounded bg-red-50 px-2 py-1 text-xs text-red-800 dark:bg-red-950/30 dark:text-red-300">
                {c.erro_legivel}
              </p>
            )}
            {aberta === c.id && (
              <div className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
                <div className="rounded border px-2 py-1">
                  <p className="font-medium">Meta</p>
                  <p>Estado: {ROTULO[c.estado_meta] || c.estado_meta}</p>
                  <p>Enviada em: {c.enviado_em || '—'}</p>
                  <p className="break-words">Resposta: {c.resposta_meta || 'ainda sem resposta'}</p>
                </div>
                <div className="rounded border px-2 py-1">
                  <p className="font-medium">Google</p>
                  <p>Estado: {ROTULO[c.estado_google] || c.estado_google || 'Pendente'}</p>
                  <p>Confirmada em: {c.enviado_google_em || '—'}</p>
                  <p className="break-words">
                    Resposta: {c.resposta_google || 'ainda sem confirmação do Maestro'}
                  </p>
                  {!c.tem_gclid && !c.tem_hash_google && (
                    <p className="text-muted-foreground">
                      Sem gclid nem telefone em hash: o Google não aceita esta venda.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}
    </div>
  )
}
