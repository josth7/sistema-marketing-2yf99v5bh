/**
 * Rotas de captura — checklist de UTM e pixel (SPEC-4-005, 23/11).
 *
 * Um cartão por rota (Anúncios Meta, Anúncios Google, Site, WhatsApp direto,
 * Instagram orgânico) com o estado verde/amarelo/vermelho, os três números do
 * cálculo diário (origem registrada, campanha chegando, vendas aceitas), os
 * leads usados no cálculo, a ação sugerida e as conferências manuais com
 * "Marcar conferido". No topo, a origem registrada geral e a contagem de
 * "origem não registrada" (nunca presumida). Bloco fixo com o padrão de UTM.
 * O botão de marcar só aparece com manage_criteria (usePode, SPEC-4-003); quem
 * decide é o servidor (403) — a agência só vê.
 */
import { useCallback, useEffect, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { EstadoCarregando, EstadoErro } from '@/components/base/estados'
import { CabecalhoTela } from '@/components/base/visual'
import {
  listarRotas,
  marcarConferido,
  type RotaCaptura,
  type RotasResposta,
  type ItemManual,
} from '@/lib/marketing/instrumentacao'
import { usePode } from '@/lib/marketing/permissoes'
import { GeradorUtm } from '@/components/base/gerador-utm'

const COR_ESTADO: Record<string, string> = {
  verde: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  amarelo: 'bg-amber-100 text-amber-800 border-amber-300',
  vermelho: 'bg-red-100 text-red-800 border-red-300',
}

const BORDA_ESTADO: Record<string, string> = {
  verde: 'border-l-emerald-500',
  amarelo: 'border-l-amber-500',
  vermelho: 'border-l-red-500',
}

function ddmm(iso: string): string {
  const s = String(iso || '').replace(' ', 'T')
  const d = new Date(s)
  if (isNaN(d.getTime())) return ''
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
}

function ddmmhhmm(iso: string): string {
  const s = String(iso || '').replace(' ', 'T')
  const d = new Date(s)
  if (isNaN(d.getTime())) return ''
  return (
    d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) +
    ' ' +
    d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  )
}

function pct(n: number): string {
  return String(n).replace('.', ',') + '%'
}

export default function RotasCaptura() {
  const { podeAcao, carregado } = usePode()
  const [dados, setDados] = useState<RotasResposta | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [marcando, setMarcando] = useState<{ rota: RotaCaptura; item: ItemManual } | null>(null)
  const [nota, setNota] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erroMarcar, setErroMarcar] = useState('')

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro('')
    try {
      setDados(await listarRotas())
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao carregar as rotas')
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    void carregar()
  }, [carregar])

  const podeMarcar = carregado && podeAcao('manage_criteria') && !!dados?.pode_marcar

  const confirmarMarcacao = async () => {
    if (!marcando) return
    setSalvando(true)
    setErroMarcar('')
    try {
      const nova = await marcarConferido({
        rota: marcando.rota.rota,
        item: marcando.item.item,
        nota: nota.trim(),
      })
      setDados((d) =>
        d ? { ...d, rotas: d.rotas.map((r) => (r.rota === nova.rota ? nova : r)) } : d,
      )
      setMarcando(null)
      setNota('')
    } catch (e) {
      setErroMarcar(e instanceof Error ? e.message : 'Não foi possível marcar')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl">
      <CabecalhoTela
        titulo="Rotas de captura"
        subtitulo="Por onde os leads chegam e se a origem, a campanha e as vendas estão sendo registradas. O sistema confere sozinho uma vez por dia (últimos 7 dias); o que é conferência manual a gestão marca aqui."
        acoes={
          <Button variant="outline" size="sm" onClick={() => void carregar()}>
            Atualizar
          </Button>
        }
      />

      {carregando && <EstadoCarregando />}
      {erro && <EstadoErro mensagem={erro} onTentarNovamente={() => void carregar()} />}

      {!carregando && !erro && dados && (
        <div className="space-y-5">
          {/* cálculo e falha */}
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {dados.calculado_em ? (
              <span>Cálculo de {ddmmhhmm(dados.calculado_em)}</span>
            ) : (
              <span>Aguardando o primeiro cálculo diário (06:30).</span>
            )}
            {dados.falhou_depois_do_calculo && (
              <span className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-amber-800">
                O último cálculo falhou em {ddmmhhmm(dados.ultima_falha_em)} — mostrando o cálculo
                de {ddmm(dados.calculado_em)}
              </span>
            )}
            {!dados.falhou_depois_do_calculo && dados.calculado_em && dados.desatualizado && (
              <span className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-amber-800">
                Cálculo de {ddmm(dados.calculado_em)} — o de hoje ainda não rodou
              </span>
            )}
          </div>

          {/* origem registrada (geral) */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Origem registrada (todas as rotas)</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-6 text-sm">
              <div>
                <p className="text-2xl font-semibold">{pct(dados.geral.pct_origem)}</p>
                <p className="text-muted-foreground">
                  {dados.geral.leads_com_origem} de {dados.geral.leads_7d} leads novos com origem
                </p>
              </div>
              <div>
                <p
                  className={
                    'text-2xl font-semibold ' + (dados.geral.sem_origem > 0 ? 'text-red-700' : '')
                  }
                >
                  {dados.geral.sem_origem}
                </p>
                <p className="text-muted-foreground">com origem não registrada</p>
              </div>
              {dados.geral.sem_rota > 0 && (
                <div>
                  <p className="text-2xl font-semibold">{dados.geral.sem_rota}</p>
                  <p className="text-muted-foreground">
                    com outra origem (manual, importação, carteira)
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* rotas */}
          <div className="grid gap-4 md:grid-cols-2">
            {dados.rotas.map((r) => (
              <Card
                key={r.rota}
                className={'border-l-4 ' + (BORDA_ESTADO[r.estado] || 'border-l-gray-300')}
              >
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-base">{r.nome}</CardTitle>
                    <span
                      className={
                        'rounded-full border px-2 py-0.5 text-xs font-medium ' +
                        (COR_ESTADO[r.estado] || 'bg-gray-100 text-gray-700')
                      }
                    >
                      {r.estado || '—'}
                    </span>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <p className="text-lg font-semibold">{r.leads_7d}</p>
                      <p className="text-xs text-muted-foreground">
                        {r.leads_7d === 0 ? 'sem leads no período' : 'leads usados no cálculo'}
                      </p>
                    </div>
                    <div>
                      <p className="text-lg font-semibold">
                        {r.confere_campanha ? (r.leads_7d > 0 ? pct(r.pct_campanha) : '—') : 'n/a'}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {r.confere_campanha
                          ? `com campanha (${r.leads_com_campanha} de ${r.leads_7d})`
                          : 'campanha não se aplica'}
                      </p>
                    </div>
                    <div>
                      <p className="text-lg font-semibold">
                        {r.confere_conversao ? r.conversoes_30d : 'n/a'}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {r.confere_conversao
                          ? r.rota === 'meta_ads'
                            ? 'vendas aceitas pela Meta (30 dias)'
                            : 'vendas aceitas pelo Google (30 dias)'
                          : 'conversão não se aplica'}
                      </p>
                    </div>
                  </div>

                  {r.motivos.length > 0 && (
                    <ul className="space-y-1">
                      {r.motivos.map((m, i) => (
                        <li
                          key={i}
                          className={m.nivel === 'vermelho' ? 'text-red-700' : 'text-amber-800'}
                        >
                          • {m.texto}
                        </li>
                      ))}
                    </ul>
                  )}

                  {r.acao_sugerida && (
                    <p className="rounded-md bg-muted px-3 py-2">
                      <span className="font-medium">Ação: </span>
                      {r.acao_sugerida}
                    </p>
                  )}
                  {r.estado === 'vermelho' && r.vermelho_desde && (
                    <p className="text-xs text-muted-foreground">
                      Vermelho desde {ddmm(r.vermelho_desde)}
                    </p>
                  )}

                  {r.itens_manuais.length > 0 && (
                    <div className="space-y-2 border-t pt-3">
                      <p className="text-xs font-medium uppercase text-muted-foreground">
                        Conferência manual
                      </p>
                      {r.itens_manuais.map((it) => (
                        <div
                          key={it.item}
                          className="flex flex-wrap items-center justify-between gap-2"
                        >
                          <div>
                            <p className="font-medium">{it.nome}</p>
                            <p className="text-xs text-muted-foreground">
                              {it.conferido_em
                                ? `Conferido em ${ddmmhhmm(it.conferido_em)}${
                                    it.conferido_por_nome ? ' por ' + it.conferido_por_nome : ''
                                  }${it.nota ? ' — ' + it.nota : ''}`
                                : 'Nunca conferido'}
                            </p>
                          </div>
                          {podeMarcar && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setMarcando({ rota: r, item: it })
                                setNota('')
                                setErroMarcar('')
                              }}
                            >
                              Marcar conferido
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>

          {/* padrão de UTM */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Padrão de UTM</CardTitle>
            </CardHeader>
            <CardContent className="text-sm">
              <p className="mb-2 text-muted-foreground">
                Use nos links dos anúncios e do site. A agência ajusta nos anúncios e avisa; a
                gestão marca a conferência aqui.
              </p>
              <ul className="space-y-1">
                {dados.padrao_utm.map((u) => (
                  <li key={u.campo}>
                    <code className="rounded bg-muted px-1">{u.campo}</code> = {u.valores}
                  </li>
                ))}
              </ul>
              {/* 30/11: como a campanha do Google chega ao lead */}
              <div className="mt-3 rounded-md border bg-muted/40 p-3">
                <p className="font-medium">
                  Como o sistema descobre a campanha de quem chama no WhatsApp
                </p>
                <p className="mt-1 text-muted-foreground">
                  Anúncio da Meta com botão de WhatsApp já traz a campanha sozinho. Para o Google e
                  para o site, o botão de WhatsApp precisa levar, na mensagem pronta, o link da
                  página com as UTMs (por exemplo{' '}
                  <code className="rounded bg-muted px-1">
                    ?utm_source=google&amp;utm_medium=cpc&amp;utm_campaign=nome-da-campanha
                  </code>
                  ). A cada 10 minutos o sistema lê essas mensagens e grava no lead a origem e a
                  campanha (aparece no CRM, ao lado da origem do cliente, e conta aqui em &quot;com
                  campanha&quot;). Origem que já veio do anúncio da Meta, da carteira ou de
                  importação não é trocada.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* 02/12: gerador de link com UTM (só monta o link no navegador) */}
      <div className="mt-4">
        <GeradorUtm />
      </div>

      <Dialog open={!!marcando} onOpenChange={(v) => !v && setMarcando(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Marcar conferido — {marcando?.item.nome} ({marcando?.rota.nome})
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              Grava quem conferiu e quando, e recalcula o estado da rota.
            </p>
            <Textarea
              placeholder="Observação (opcional): o que foi conferido e com quem"
              value={nota}
              maxLength={300}
              onChange={(e) => setNota(e.target.value)}
            />
            {erroMarcar && <p className="text-destructive">{erroMarcar}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setMarcando(null)} disabled={salvando}>
                Cancelar
              </Button>
              <Button onClick={() => void confirmarMarcacao()} disabled={salvando}>
                {salvando ? 'Gravando…' : 'Confirmar'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
