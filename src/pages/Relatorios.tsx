/**
 * Página de Relatórios (SPEC-2-004, card 3b491438, CA-2-10).
 *
 * Relatório executivo de quinzena fechada — factual, sem IA. Neste card:
 * geração MANUAL autenticada (draft persistida), prévia do template com
 * fixture de demonstração (isolada) e lista dos relatórios gerados.
 * NADA é enviado (job/inbox são do card a70d5ab8).
 */
import { useCallback, useEffect, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { AlertTriangle, FileText, FlaskConical, Scale } from 'lucide-react'
import {
  CabecalhoPagina,
  EstadoCarregando,
  EstadoErro,
  EstadoVazio,
} from '@/components/base/estados'
import { CabecalhoTela } from '@/components/base/visual'
import pb from '@/lib/pocketbase/client'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import { tickTeste } from '@/lib/marketing/caixa'
import {
  blocoComparativo,
  destaqueAtrasada,
  parseJson,
  parseSnapshot,
  resumoFactual,
  rotuloQuinzena,
  type CoberturaCanalItem,
  type DecisaoRef,
  type EligibilidadeComparacao,
  type LinhaObjetivo,
  type RelatorioDetalhe,
  type RelatorioItem,
  type SnapshotRelatorio,
} from '@/lib/marketing/relatorio'
import { formatarInteiro, formatarMoeda } from '@/lib/marketing/types'
import { usePode } from '@/lib/marketing/permissoes'

interface ErrosServidor {
  ok: boolean
  erro: string
  campos?: Record<string, unknown>
}

/** Lê o corpo do erro cobrindo SDK v0.26 (corpo em e.response) e validação nativa. */
function lerErro(e: unknown): { erro: string; campos: Record<string, string> } {
  const sdk = e as {
    response?: { data?: ErrosServidor } & ErrosServidor
    data?: ErrosServidor
  }
  const detail = sdk.response?.data ?? sdk.response ?? sdk.data
  const campos: Record<string, string> = {}
  if (detail?.campos && typeof detail.campos === 'object') {
    for (const [campo, det] of Object.entries(detail.campos)) {
      if (det && typeof det === 'object' && 'message' in det)
        campos[campo] = String((det as { message: string }).message)
      else campos[campo] = String(det)
    }
  }
  return { erro: detail?.erro || getErrorMessage(e), campos }
}

/** Quinzenas fechadas disponíveis (últimos 6 meses, só as já terminadas). */
function quinzenasFechadas(): Array<{ value: string; label: string }> {
  const out: Array<{ value: string; label: string }> = []
  const hojeISO = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
  const agora = new Date(`${hojeISO}T12:00:00Z`)
  for (let m = 0; m < 6; m++) {
    const base = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth() - m, 1))
    const ano = base.getUTCFullYear()
    const mes = String(base.getUTCMonth() + 1).padStart(2, '0')
    const ultimo = new Date(Date.UTC(ano, base.getUTCMonth() + 1, 0)).getUTCDate()
    const q1fim = `${ano}-${mes}-15`
    if (q1fim < hojeISO)
      out.push({ value: `${ano}-${mes}-01|${q1fim}`, label: `1ª quinzena (${mes}/${ano}: 01–15)` })
    const q2fim = `${ano}-${mes}-${String(ultimo).padStart(2, '0')}`
    if (q2fim < hojeISO)
      out.push({
        value: `${ano}-${mes}-16|${q2fim}`,
        label: `2ª quinzena (${mes}/${ano}: 16–${String(ultimo).padStart(2, '0')})`,
      })
  }
  return out
}

export default function Relatorios() {
  // SPEC-4-003: botões de gravar só com a ação de gravação na sessão
  const { podeAcao } = usePode()
  const [itens, setItens] = useState<RelatorioItem[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [user, setUser] = useState(pb.authStore.isValid ? pb.authStore.record : null)
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erroAuth, setErroAuth] = useState<string | null>(null)
  const [entrando, setEntrando] = useState(false)
  const [periodo, setPeriodo] = useState('')
  const [gerando, setGerando] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  const [errosCampo, setErrosCampo] = useState<Record<string, string>>({})
  const [detalhe, setDetalhe] = useState<RelatorioDetalhe | null>(null)
  const [aberto, setAberto] = useState<string | null>(null)
  const [repAberto, setRepAberto] = useState<string | null>(null)
  const [repMotivo, setRepMotivo] = useState('')
  const [repChave, setRepChave] = useState('')
  const [repEnviando, setRepEnviando] = useState(false)
  const [repErro, setRepErro] = useState<string | null>(null)
  const [repResultado, setRepResultado] = useState<string | null>(null)
  const [tickRodando, setTickRodando] = useState(false)
  const [tickResultado, setTickResultado] = useState<string | null>(null)
  // ---- resumo de IA (SPEC-3-003 card 2) ----
  const [resumo, setResumo] = useState<{
    id: string
    estado: string
    rascunho: string
    texto_publicado: string | null
    revisado_por: string | null
    revisado_em: string | null
    revisao_nota: string | null
    prazo_revisao_em: string | null
    rotulo: string
  } | null>(null)
  const [podeRevisar, setPodeRevisar] = useState(false)
  const [resumoTexto, setResumoTexto] = useState('')
  const [resumoNota, setResumoNota] = useState('')
  const [resumoEnviando, setResumoEnviando] = useState(false)
  const [resumoMsg, setResumoMsg] = useState<string | null>(null)
  const [resumoErro, setResumoErro] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    if (!pb.authStore.isValid) {
      setCarregando(false)
      setErro('Entre com o seu usuário para gerar e ver os relatórios.')
      return
    }
    setCarregando(true)
    setErro(null)
    try {
      const res = (await pb.send('/backend/v1/reports', { method: 'GET' })) as {
        itens?: RelatorioItem[]
      }
      setItens(Array.isArray(res.itens) ? res.itens : [])
    } catch (e) {
      setErro(getErrorMessage(e))
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    if (pb.authStore.isValid) void carregar()
  }, [carregar])

  const entrar = async () => {
    setEntrando(true)
    setErroAuth(null)
    try {
      await pb.collection('users').authWithPassword(email, senha)
      setUser(pb.authStore.isValid ? pb.authStore.record : null)
      setAviso(null)
      await carregar()
    } catch {
      setErroAuth('Login inválido. Confira o e-mail e a senha.')
    } finally {
      setEntrando(false)
    }
  }

  const sair = () => {
    pb.authStore.clear()
    setUser(null)
    setItens([])
    setDetalhe(null)
    setErro(null)
  }

  const gerar = async () => {
    if (!periodo) {
      setAviso('Escolha a quinzena antes de gerar.')
      return
    }
    const [ini, fim] = periodo.split('|')
    setGerando(true)
    setErrosCampo({})
    setAviso(null)
    try {
      const res = (await pb.send('/backend/v1/reports/generate', {
        method: 'POST',
        body: JSON.stringify({ period_start: ini, period_end: fim }),
      })) as { warnings?: string[]; id?: string }
      setAviso(
        'Relatório gerado e salvo (rascunho) — nada é enviado nesta fase.' +
          (res.warnings && res.warnings.length > 0 ? ` Avisos: ${res.warnings.join(' ')}` : ''),
      )
      await carregar()
    } catch (e) {
      const { erro: msg, campos } = lerErro(e)
      if (Object.keys(campos).length > 0) setErrosCampo(campos)
      setAviso(msg)
    } finally {
      setGerando(false)
    }
  }

  const abrir = async (id: string) => {
    setAberto(id)
    setAviso(null)
    setResumo(null)
    setResumoMsg(null)
    setResumoErro(null)
    try {
      const res = (await pb.send(`/backend/v1/reports/${id}`, { method: 'GET' })) as {
        item?: RelatorioDetalhe
      }
      setDetalhe(res.item ?? null)
    } catch (e) {
      setAviso(lerErro(e).erro)
      setDetalhe(null)
    }
    // resumo de IA do relatório (SPEC-3-003)
    try {
      const r = (await pb.send(`/backend/v1/reports/${id}/resumo`, { method: 'GET' })) as {
        resumo?: {
          id: string
          estado: string
          rascunho: string
          texto_publicado: string | null
          revisado_por: string | null
          revisado_em: string | null
          revisao_nota: string | null
          prazo_revisao_em: string | null
          rotulo: string
        }
        pode_revisar?: boolean
      }
      setResumo(r.resumo ?? null)
      setPodeRevisar(r.pode_revisar === true)
      setResumoTexto(r.resumo?.estado === 'aguardando_revisao' ? r.resumo.rascunho : '')
    } catch {
      setResumo(null)
    } finally {
      setAberto(null)
    }
  }

  const revisarResumo = async (acao: 'aprovar' | 'editar' | 'rejeitar') => {
    if (!detalhe) return
    setResumoEnviando(true)
    setResumoErro(null)
    setResumoMsg(null)
    try {
      const body: Record<string, string> = { acao }
      if (acao === 'editar') body.texto = resumoTexto
      if (acao === 'rejeitar') body.nota = resumoNota
      const r = (await pb.send(`/backend/v1/reports/${detalhe.id}/resumo/revisar`, {
        method: 'POST',
        body,
      })) as { estado?: string; report_revision?: number; resumo_revisao_registro?: string }
      const msgFinal =
        r.estado === 'rejeitado'
          ? 'Resumo rejeitado — nada circula.'
          : 'Resumo ' + (r.estado ?? '') + ' — revisão ' + (r.report_revision ?? '') + ' entregue.'
      await abrir(detalhe.id)
      await carregar()
      // a mensagem vem DEPOIS do recarregamento (abrir reseta o painel)
      setResumoMsg(msgFinal)
    } catch (e) {
      setResumoErro(lerErro(e).erro)
    } finally {
      setResumoEnviando(false)
    }
  }

  // ---- republicação administrativa (SPEC-2-004: motivo + idempotência) ----
  const abrirRepublicar = (id: string) => {
    setRepAberto(id)
    setRepMotivo('')
    setRepChave('rep-' + id + '-' + Date.now().toString(36))
    setRepErro(null)
    setRepResultado(null)
  }

  const confirmarRepublicar = async () => {
    if (!repAberto) return
    setRepEnviando(true)
    setRepErro(null)
    setRepResultado(null)
    try {
      const r = (await pb.send(`/backend/v1/reports/${repAberto}/republish`, {
        method: 'POST',
        body: { revision_reason: repMotivo, idempotency_key: repChave },
      })) as { id?: string; report_revision?: number; replay?: boolean; aviso?: string }
      setRepResultado(
        r.replay
          ? 'Replay: a MESMA revisão ' +
              (r.report_revision ?? '') +
              ' foi devolvida (nada duplicado)'
          : 'Revisão ' +
              (r.report_revision ?? '') +
              ' criada e entregue na caixa dos destinatários atuais',
      )
      await carregar()
    } catch (e) {
      setRepErro(lerErro(e).erro)
    } finally {
      setRepEnviando(false)
    }
  }

  // ---- job automático com relógio de teste (SPEC-2-004: prova sem esperar o cron) ----
  const rodarJobAgora = async () => {
    setTickRodando(true)
    setTickResultado(null)
    try {
      const r = (await tickTeste()) as {
        tick?: {
          hojeRef?: string
          snapshots_criados?: number
          itens_criados?: number
          avisos?: string[]
        }
      }
      const t = r.tick || {}
      setTickResultado(
        'Job executado (relógio ' +
          (t.hojeRef ?? 'hoje') +
          '): ' +
          (t.snapshots_criados ?? 0) +
          ' relatório(s) gerado(s), ' +
          (t.itens_criados ?? 0) +
          ' entrega(s) na caixa' +
          (t.avisos && t.avisos.length > 0 ? ' · avisos: ' + t.avisos.join(' | ') : ''),
      )
      await carregar()
    } catch (e) {
      setTickResultado(lerErro(e).erro)
    } finally {
      setTickRodando(false)
    }
  }

  const hojeISO = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)

  return (
    <div className="flex-1 p-6 md:p-10 space-y-6">
      <CabecalhoTela
        titulo="Relatório executivo (prévia)"
        subtitulo="Resumo factual da quinzena fechada — sem IA; comparação só quando as janelas são comparáveis; nada é enviado nesta fase (envio automático é o próximo card)."
      />

      <div className="flex items-start gap-2 rounded-cartao border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Envio automático: <strong>DESATIVADO</strong> — aguarda confirmação do calendário e dos
          destinatários pelo dono. Provas do job automático usam política de teste (fixture).
        </span>
        {podeAcao('approve_reports', 'manage_criteria') && (
          <button
            onClick={() => void rodarJobAgora()}
            disabled={tickRodando}
            className="ml-auto shrink-0 rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-50 disabled:opacity-60"
          >
            {tickRodando ? 'Rodando…' : 'Rodar job agora (teste)'}
          </button>
        )}
      </div>

      {tickResultado && (
        <p className="rounded-cartao border border-border bg-white px-4 py-2 text-sm">
          {tickResultado}
        </p>
      )}

      {user && (
        <div className="flex items-center justify-between rounded-cartao border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm">
          <span>
            Conectado como <strong>{user.email}</strong>
          </span>
          <Button size="sm" variant="ghost" onClick={sair}>
            Sair
          </Button>
        </div>
      )}
      {!user && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Entrar para gerar e ver relatórios</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="senha">Senha</Label>
              <Input
                id="senha"
                type="password"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
              />
            </div>
            {erroAuth && <p className="text-sm text-destructive">{erroAuth}</p>}
            <Button onClick={() => void entrar()} disabled={entrando || !email || !senha}>
              {entrando ? 'Entrando…' : 'Entrar'}
            </Button>
          </CardContent>
        </Card>
      )}

      {user && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Gerar relatório de uma quinzena fechada</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="periodo">Quinzena</Label>
              <Select value={periodo} onValueChange={setPeriodo}>
                <SelectTrigger id="periodo" className="w-full sm:w-80">
                  <SelectValue placeholder="Escolha a quinzena" />
                </SelectTrigger>
                <SelectContent>
                  {quinzenasFechadas().map((q) => (
                    <SelectItem key={q.value} value={q.value}>
                      {q.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errosCampo['period_start'] && (
                <p className="text-sm text-destructive">{errosCampo['period_start']}</p>
              )}
            </div>
            {podeAcao('approve_reports', 'manage_criteria') && (
              <Button onClick={() => void gerar()} disabled={gerando || !periodo}>
                {gerando ? 'Gerando…' : 'Gerar relatório'}
              </Button>
            )}
            {aviso && <p className="text-sm text-foreground">{aviso}</p>}
          </CardContent>
        </Card>
      )}

      {user && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Relatórios gerados</CardTitle>
          </CardHeader>
          <CardContent>
            {carregando ? (
              <EstadoCarregando linhas={2} />
            ) : itens.length === 0 ? (
              <EstadoVazio
                titulo="Nenhum relatório gerado ainda"
                descricao="Escolha uma quinzena fechada e gere o primeiro relatório."
              />
            ) : (
              <div className="space-y-3">
                {itens.map((it) => (
                  <div
                    key={it.id}
                    className="rounded-cartao border border-gray-200 bg-white p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">rascunho</Badge>
                      <span className="text-xs text-muted-foreground">
                        rev. {it.report_revision} · template {it.template_version}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        gerado em {String(it.generated_at ?? '').slice(0, 10)}
                      </span>
                    </div>
                    <p className="text-sm font-medium">
                      {rotuloQuinzena(it.period_start, it.period_end)}
                    </p>
                    {parseJson<string[]>(it.warnings, []).length > 0 && (
                      <p className="text-xs text-amber-700 flex items-start gap-1">
                        <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                        {parseJson<string[]>(it.warnings, []).join(' ')}
                      </p>
                    )}
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => abrir(it.id)}
                        disabled={aberto === it.id}
                      >
                        {aberto === it.id ? 'Abrindo…' : 'Ver prévia'}
                      </Button>
                      {podeAcao('approve_reports', 'manage_criteria') && (
                        <Button size="sm" variant="outline" onClick={() => abrirRepublicar(it.id)}>
                          Republicar com motivo
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {detalhe && (
              <div className="mt-4 border-t pt-4">
                <TemplateRelatorio
                  titulo={rotuloQuinzena(detalhe.period_start, detalhe.period_end)}
                  geradoEm={String(detalhe.generated_at ?? '').slice(0, 10)}
                  tituloPeriodo={{ inicio: detalhe.period_start, fim: detalhe.period_end }}
                  cobertura={
                    parseJson<{ canais?: CoberturaCanalItem[] } | null>(
                      detalhe.coverage_by_source,
                      null,
                    )?.canais ??
                    parseJson<{ canais: CoberturaCanalItem[] }>(detalhe.coverage_by_source, {
                      canais: [],
                    }).canais
                  }
                  janelaDias={
                    parseJson<{ janela_dias: number }>(detalhe.coverage_by_source, {
                      janela_dias: 0,
                    }).janela_dias
                  }
                  snapshot={parseSnapshot(detalhe.data_snapshot_json)}
                  eligibility={parseJson<EligibilidadeComparacao>(
                    detalhe.comparison_eligibility,
                    null,
                  )}
                  warnings={parseJson<string[]>(detalhe.warnings, [])}
                  decisoes={parseJson<DecisaoRef[]>(detalhe.decision_refs, [])}
                  avisoAlertas={
                    parseJson<{ aviso: string }>(detalhe.alert_refs, { aviso: '' }).aviso ||
                    'sem alertas'
                  }
                />
                {resumo && (
                  <div className="mt-4 rounded-cartao border border-amber-300 bg-amber-50 p-4 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className="bg-amber-200 text-amber-900">{resumo.rotulo}</Badge>
                      <Badge variant="secondary">{resumo.estado}</Badge>
                    </div>
                    {resumo.estado === 'aguardando_revisao' && podeRevisar && (
                      <div className="space-y-2">
                        <p className="text-xs text-muted-foreground">
                          Checklist: cada frase é verificável no relatório? Sem recomendação de
                          ação? Sem dado externo? (prazo:{' '}
                          {String(resumo.prazo_revisao_em ?? '').slice(0, 16)})
                        </p>
                        <textarea
                          className="w-full rounded border border-gray-300 p-2 text-sm"
                          rows={5}
                          value={resumoTexto}
                          onChange={(ev) => setResumoTexto(ev.target.value)}
                        />
                        <Input
                          placeholder="Nota (obrigatória para rejeitar)"
                          value={resumoNota}
                          onChange={(ev) => setResumoNota(ev.target.value)}
                        />
                        {podeAcao('review_ai_summary') && (
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              onClick={() => revisarResumo('aprovar')}
                              disabled={resumoEnviando}
                            >
                              Aprovar
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => revisarResumo('editar')}
                              disabled={
                                resumoEnviando ||
                                resumoTexto.trim() === '' ||
                                resumoTexto.length > 2500
                              }
                            >
                              Salvar e publicar editado
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => revisarResumo('rejeitar')}
                              disabled={resumoEnviando || resumoNota.trim() === ''}
                            >
                              Rejeitar
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                    {resumo.estado !== 'aguardando_revisao' && (
                      <p className="text-sm whitespace-pre-wrap">
                        {resumo.texto_publicado || resumo.rascunho}
                      </p>
                    )}
                    {resumo.revisado_em && (
                      <p className="text-xs text-muted-foreground">
                        revisado em {String(resumo.revisado_em).slice(0, 10)}
                        {resumo.revisao_nota ? ' — ' + resumo.revisao_nota : ''}
                      </p>
                    )}
                    {resumoMsg && <p className="text-sm text-green-700">{resumoMsg}</p>}
                    {resumoErro && <p className="text-sm text-red-700">{resumoErro}</p>}
                  </div>
                )}
                {!resumo && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Resumo de IA indisponível para este relatório.
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {repAberto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Republicar relatório"
          onClick={() => setRepAberto(null)}
        >
          <div
            className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl"
            onClick={(ev) => ev.stopPropagation()}
          >
            <h2 className="text-lg font-semibold">Republicar relatório</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Cria uma revisão nova com os dados atuais e entrega na caixa dos destinatários atuais.
              O snapshot anterior continua intacto. Repetir a MESMA abertura de diálogo devolve a
              MESMA revisão (nada duplicado).
            </p>
            <div className="mt-3 space-y-2">
              <Label htmlFor="rep-motivo">Motivo da republicação (obrigatório)</Label>
              <Input
                id="rep-motivo"
                value={repMotivo}
                onChange={(e) => setRepMotivo(e.target.value)}
                placeholder="Ex.: carga do Google completou a cobertura da quinzena"
              />
              {repErro && <p className="text-sm text-destructive">{repErro}</p>}
              {repResultado && <p className="text-sm text-emerald-700">{repResultado}</p>}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setRepAberto(null)}>
                Cancelar
              </Button>
              <Button
                onClick={() => void confirmarRepublicar()}
                disabled={repEnviando || !repMotivo.trim()}
              >
                {repEnviando ? 'Republicando…' : 'Republicar'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Prévia do relatório — SÓ dados reais do relatório gerado (18/11). Antes, o
 * que vinha vazio era trocado por dados de demonstração (fixture) e aparecia
 * para o usuário como se fosse real. Agora vazio aparece como vazio.
 */
function TemplateRelatorio(props: {
  titulo: string
  geradoEm: string
  tituloPeriodo: { inicio: string; fim: string }
  cobertura: CoberturaCanalItem[] | null
  janelaDias: number
  snapshot: SnapshotRelatorio | null
  eligibility: EligibilidadeComparacao | null
  warnings: string[]
  decisoes: DecisaoRef[]
  avisoAlertas: string
}) {
  const hojeISO = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
  const snap = props.snapshot
  const cob = props.cobertura ?? []
  const elig = props.eligibility
  const warnings = props.warnings
  const decisoes = props.decisoes

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold">{props.titulo}</h3>
          <p className="text-xs text-muted-foreground">gerado em {props.geradoEm}</p>
        </div>
        <Badge variant="outline">modelo padrão</Badge>
      </div>

      <p className="text-sm text-foreground">
        {resumoFactual(props.tituloPeriodo.inicio, props.tituloPeriodo.fim, cob, warnings)}
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-cartao border border-gray-200 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Cobertura por fonte
          </p>
          <div className="mt-2 space-y-1">
            {cob.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Sem dados de cobertura neste relatório.
              </p>
            )}
            {cob.map((c) => (
              <div key={c.canal} className="flex justify-between text-sm">
                <span>{c.canal}</span>
                <span>{c.dias} dia(s)</span>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-cartao border border-gray-200 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Comparação com a quinzena anterior
          </p>
          {snap && elig && elig.valida ? (
            <div className="mt-2 space-y-1 text-sm">
              {(
                blocoComparativo(
                  snap as unknown as { atual: number | null; anterior: number | null },
                  null,
                ) as unknown as Array<{ rotulo: string; valor: string }>
              ).map((b) => (
                <div key={b.rotulo} className="flex justify-between">
                  <span>{b.rotulo}</span>
                  <span>{b.valor}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-sm text-foreground">
              Comparação suprimida — {elig?.motivo ?? 'janelas não comparáveis'}
            </p>
          )}
        </div>
      </div>

      {warnings.length > 0 && (
        <div className="rounded-cartao border border-amber-200 bg-amber-50 p-3">
          <p className="flex items-start gap-1 text-xs text-amber-700">
            <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            {warnings.join(' ')}
          </p>
        </div>
      )}

      <div className="space-y-3">
        <TabelaObjetivos
          titulo="Pago — indicadores por objetivo"
          linhas={snap?.pago?.porObjetivo ?? []}
        />
        <TabelaObjetivos
          titulo="Orgânico — indicadores por objetivo"
          linhas={snap?.organico?.porObjetivo ?? []}
        />
        {!snap && (
          <p className="text-sm text-muted-foreground">
            Sem indicadores registrados neste relatório.
          </p>
        )}
      </div>

      <div className="rounded-cartao border border-gray-200 p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Decisões em aberto
        </p>
        <div className="mt-2 space-y-1">
          {decisoes.length === 0 && (
            <p className="text-sm text-muted-foreground">Nenhuma decisão em aberto.</p>
          )}
          {decisoes.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center gap-2">
              {d.atrasada && destaqueAtrasada(d.review_date, hojeISO) && (
                <Badge className="bg-red-100 text-red-800">
                  <Scale className="h-3 w-3 mr-1" />
                  atrasada 2+ ciclos
                </Badge>
              )}
              <span className={d.atrasada ? 'text-sm' : 'text-sm text-muted-foreground'}>
                {d.title} — revisão em {d.review_date ?? '—'}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-cartao border border-gray-200 p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Alertas
        </p>
        <p className="mt-1 text-sm text-muted-foreground">{props.avisoAlertas}</p>
      </div>
    </div>
  )
}

function MiniValor(props: { rotulo: string; valor: string }) {
  return (
    <div className="rounded-cartao border border-gray-200 p-3">
      <p className="text-xs text-muted-foreground">{props.rotulo}</p>
      <p className="text-lg font-semibold">{props.valor}</p>
    </div>
  )
}

function TabelaObjetivos(props: { titulo: string; linhas: LinhaObjetivo[] }) {
  if (!props.linhas || props.linhas.length === 0) return null
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {props.titulo}
      </p>
      <div className="mt-1 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="py-1 pr-3">Objetivo</th>
              <th className="py-1 pr-3">Gasto</th>
              <th className="py-1 pr-3">Impressões</th>
              <th className="py-1 pr-3">Cliques</th>
              <th className="py-1">Resultados</th>
              <th className="py-1">Custo por resultado</th>
            </tr>
          </thead>
          <tbody>
            {props.linhas.map((l) => (
              <tr key={String(l.objetivo)} className="border-t border-gray-100">
                <td className="py-1 pr-3 font-medium">{String(l.objetivo)}</td>
                <td className="py-1 pr-3">
                  {l.metricas && typeof l.metricas === 'object' && 'gasto' in l.metricas
                    ? formatarMoeda(Number((l.metricas as Record<string, unknown>).gasto ?? 0))
                    : '—'}
                </td>
                <td className="py-1 pr-3">
                  {l.metricas && typeof l.metricas === 'object' && 'impressoes' in l.metricas
                    ? formatarInteiro(
                        Number((l.metricas as Record<string, unknown>).impressoes ?? 0),
                      )
                    : '—'}
                </td>
                <td className="py-1 pr-3">
                  {l.metricas && typeof l.metricas === 'object' && 'cliques' in l.metricas
                    ? formatarInteiro(Number((l.metricas as Record<string, unknown>).cliques ?? 0))
                    : '—'}
                </td>
                <td className="py-1">
                  {l.metricas && typeof l.metricas === 'object' && 'resultados' in l.metricas
                    ? (l.metricas as Record<string, unknown>).resultados === null
                      ? '—'
                      : formatarInteiro(
                          Number((l.metricas as Record<string, unknown>).resultados ?? 0),
                        )
                    : '—'}
                </td>
                <td className="py-1">
                  {l.metricas && typeof l.metricas === 'object' && 'custoPorResultado' in l.metricas
                    ? (l.metricas as Record<string, unknown>).custoPorResultado === null
                      ? '—'
                      : formatarMoeda(
                          Number((l.metricas as Record<string, unknown>).custoPorResultado ?? 0),
                        )
                    : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
