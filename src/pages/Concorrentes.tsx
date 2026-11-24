/**
 * Página de Concorrentes (fase 4, card 4).
 * SPEC-4-004 (23/11): cadastro de concorrentes com canais e links (criar, editar,
 * desativar), observações da equipe e o parecer comparativo da IA — rascunho com o
 * rótulo "Gerado por IA — validar antes de decidir", revisão e histórico.
 * Botões de gravar só com a ação na sessão (usePode, SPEC-4-003); o servidor decide (403).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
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
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { EstadoCarregando, EstadoErro, EstadoVazio } from '@/components/base/estados'
import { CabecalhoTela } from '@/components/base/visual'
import pb from '@/lib/pocketbase/client'
import {
  TIPOS_OBS,
  CONCORRENTES_FIXOS,
  TEXTO_SEM_CONCORRENTE,
  ROTULO_IA,
  listarObs,
  criarObs,
  listarConcorrentes,
  criarConcorrente,
  editarConcorrente,
  listarPareceres,
  gerarParecer,
  revisarParecer,
  type ObsConcorrente,
  type Concorrente,
  type Parecer,
  type PareceresResposta,
  type FonteParecer,
} from '@/lib/marketing/concorrentes'
import { usePode } from '@/lib/marketing/permissoes'

const ROTULO_TIPO: Record<string, string> = {
  preco: 'Preço',
  lancamento: 'Lançamento',
  promocao: 'Promoção',
  produto: 'Produto',
  outro: 'Outro',
}

const COR_TIPO: Record<string, string> = {
  preco: 'bg-blue-100 text-blue-800',
  lancamento: 'bg-purple-100 text-purple-800',
  promocao: 'bg-amber-100 text-amber-800',
  produto: 'bg-emerald-100 text-emerald-800',
  outro: 'bg-gray-200 text-gray-700',
}

const SECOES: {
  chave: 'posicionamento' | 'oferta' | 'criativos' | 'preco' | 'testar'
  titulo: string
}[] = [
  { chave: 'posicionamento', titulo: 'Posicionamento' },
  { chave: 'oferta', titulo: 'Oferta' },
  { chave: 'criativos', titulo: 'Criativos' },
  { chave: 'preco', titulo: 'Preço' },
  { chave: 'testar', titulo: 'O que podemos testar' },
]

const LINKS: {
  campo: 'site' | 'instagram' | 'facebook' | 'biblioteca_anuncios_url'
  rotulo: string
}[] = [
  { campo: 'site', rotulo: 'Site' },
  { campo: 'instagram', rotulo: 'Instagram' },
  { campo: 'facebook', rotulo: 'Facebook' },
  { campo: 'biblioteca_anuncios_url', rotulo: 'Biblioteca de Anúncios' },
]

function ddmm(iso: string): string {
  const s = String(iso || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return ''
  return s.slice(8, 10) + '/' + s.slice(5, 7)
}

function ddmmaaaa(iso: string): string {
  const s = String(iso || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return ''
  return s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4)
}

const ROTULO_STATUS: Record<string, string> = {
  rascunho: 'Rascunho',
  revisado: 'Revisado',
  descartado: 'Descartado',
}

const COR_STATUS: Record<string, string> = {
  rascunho: 'bg-amber-100 text-amber-800',
  revisado: 'bg-emerald-100 text-emerald-800',
  descartado: 'bg-gray-200 text-gray-700',
}

type FormConc = {
  nome: string
  site: string
  instagram: string
  facebook: string
  biblioteca_anuncios_url: string
  observacao: string
}

const FORM_VAZIO: FormConc = {
  nome: '',
  site: '',
  instagram: '',
  facebook: '',
  biblioteca_anuncios_url: '',
  observacao: '',
}

export default function Concorrentes() {
  // SPEC-4-003/4-004: botões de gravar só com a ação de gravação na sessão
  const { podeAcao } = usePode()
  const podeCadastrar = podeAcao('manage_leads')
  const podeGerar = podeAcao('request_analysis')
  const podeRevisar = podeAcao('review_ai_summary')

  const [itens, setItens] = useState<ObsConcorrente[]>([])
  const [concorrentes, setConcorrentes] = useState<Concorrente[]>([])
  const [pareceres, setPareceres] = useState<PareceresResposta | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [user, setUser] = useState(pb.authStore.isValid ? pb.authStore.record : null)
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erroAuth, setErroAuth] = useState<string | null>(null)
  const [entrando, setEntrando] = useState(false)
  const [filtro, setFiltro] = useState('todos')
  const [msg, setMsg] = useState<string | null>(null)
  // observação
  const [abrirCriar, setAbrirCriar] = useState(false)
  const [nConcorrente, setNConcorrente] = useState<string>('')
  const [nTipo, setNTipo] = useState('preco')
  const [nTexto, setNTexto] = useState('')
  const [nCanal, setNCanal] = useState('')
  const [nData, setNData] = useState('')
  const [criando, setCriando] = useState(false)
  const [erroCriar, setErroCriar] = useState<string | null>(null)
  // cadastro de concorrente
  const [abrirConc, setAbrirConc] = useState(false)
  const [editandoId, setEditandoId] = useState<string | null>(null)
  const [form, setForm] = useState<FormConc>(FORM_VAZIO)
  const [salvandoConc, setSalvandoConc] = useState(false)
  const [erroConc, setErroConc] = useState<string | null>(null)
  // parecer
  const [parecerSel, setParecerSel] = useState<string | null>(null)
  const [comentario, setComentario] = useState('')
  const [revisando, setRevisando] = useState(false)
  const [gerando, setGerando] = useState(false)
  const [erroParecer, setErroParecer] = useState<string | null>(null)
  const [erroLista, setErroLista] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    if (!pb.authStore.isValid) {
      setCarregando(false)
      setErro('Entre com o seu usuário para ver os concorrentes.')
      return
    }
    setCarregando(true)
    setErro(null)
    try {
      const [obs, concs, pars] = await Promise.all([
        listarObs(),
        listarConcorrentes(),
        listarPareceres(),
      ])
      setItens(obs)
      setConcorrentes(concs)
      setPareceres(pars)
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e))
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
      setErro(null)
      await carregar()
    } catch {
      setErroAuth('Login inválido — confira e-mail e senha.')
    } finally {
      setEntrando(false)
    }
  }

  const sair = () => {
    pb.authStore.clear()
    setUser(null)
    setItens([])
    setConcorrentes([])
    setPareceres(null)
    setErro(null)
  }

  const ativos = useMemo(() => concorrentes.filter((c) => c.ativo), [concorrentes])
  const nomePorId = useMemo(() => {
    const m: Record<string, string> = {}
    for (const c of concorrentes) m[c.id] = c.nome
    return m
  }, [concorrentes])

  // nomes para o filtro e o seletor de observação: cadastrados ativos; sem cadastro, a lista antiga
  const nomesObs = useMemo(() => {
    const base = ativos.length > 0 ? ativos.map((c) => c.nome) : [...CONCORRENTES_FIXOS]
    return base
  }, [ativos])
  const nomesFiltro = useMemo(() => {
    const s = new Set<string>(nomesObs)
    for (const o of itens) s.add(o.concorrente)
    return Array.from(s)
  }, [nomesObs, itens])

  const filtrados = useMemo(
    () => (filtro === 'todos' ? itens : itens.filter((o) => o.concorrente === filtro)),
    [itens, filtro],
  )

  const contagem = useMemo(() => {
    const c: Record<string, number> = {}
    for (const o of itens) c[o.concorrente] = (c[o.concorrente] || 0) + 1
    return c
  }, [itens])

  const listaPareceres = pareceres?.itens || []
  const parecer: Parecer | null = useMemo(() => {
    if (listaPareceres.length === 0) return null
    return listaPareceres.find((p) => p.id === parecerSel) || listaPareceres[0]
  }, [listaPareceres, parecerSel])

  const abrirObs = () => {
    setNConcorrente(nomesObs[0] || '')
    setErroCriar(null)
    setAbrirCriar(true)
  }

  const criar = async () => {
    if (nConcorrente.trim() === '') {
      setErroCriar('Escolha o concorrente.')
      return
    }
    if (nTexto.trim() === '') {
      setErroCriar('Descreva o que observou.')
      return
    }
    setCriando(true)
    setErroCriar(null)
    try {
      await criarObs({
        concorrente: nConcorrente,
        tipo: nTipo,
        texto: nTexto.trim(),
        canal_visto: nCanal.trim(),
        data_obs: nData || undefined,
      })
      setAbrirCriar(false)
      setNTexto('')
      setNCanal('')
      setNData('')
      setMsg('Observação registrada.')
      await carregar()
    } catch (e) {
      setErroCriar(e instanceof Error ? e.message : String(e))
    } finally {
      setCriando(false)
    }
  }

  const abrirNovoConc = () => {
    setEditandoId(null)
    setForm(FORM_VAZIO)
    setErroConc(null)
    setAbrirConc(true)
  }

  const abrirEditarConc = (c: Concorrente) => {
    setEditandoId(c.id)
    setForm({
      nome: c.nome,
      site: c.site,
      instagram: c.instagram,
      facebook: c.facebook,
      biblioteca_anuncios_url: c.biblioteca_anuncios_url,
      observacao: c.observacao,
    })
    setErroConc(null)
    setAbrirConc(true)
  }

  const salvarConc = async () => {
    if (form.nome.trim() === '') {
      setErroConc('Informe o nome do concorrente.')
      return
    }
    for (const l of LINKS) {
      const v = form[l.campo].trim()
      if (v !== '' && !v.startsWith('https://')) {
        setErroConc(`${l.rotulo}: use um link completo começando com https://`)
        return
      }
    }
    setSalvandoConc(true)
    setErroConc(null)
    try {
      const dados = {
        nome: form.nome.trim(),
        site: form.site.trim(),
        instagram: form.instagram.trim(),
        facebook: form.facebook.trim(),
        biblioteca_anuncios_url: form.biblioteca_anuncios_url.trim(),
        observacao: form.observacao.trim(),
      }
      if (editandoId) await editarConcorrente(editandoId, dados)
      else await criarConcorrente(dados)
      setAbrirConc(false)
      setMsg(editandoId ? 'Concorrente atualizado.' : 'Concorrente cadastrado.')
      await carregar()
    } catch (e) {
      setErroConc(e instanceof Error ? e.message : String(e))
    } finally {
      setSalvandoConc(false)
    }
  }

  const alternarAtivo = async (c: Concorrente) => {
    setErroLista(null)
    try {
      await editarConcorrente(c.id, { ativo: !c.ativo })
      setMsg(c.ativo ? 'Concorrente desativado.' : 'Concorrente reativado.')
      await carregar()
    } catch (e) {
      setMsg(null)
      setErroLista(e instanceof Error ? e.message : String(e))
    }
  }

  const gerar = async () => {
    setGerando(true)
    setErroParecer(null)
    try {
      await gerarParecer()
      setMsg('Pedido enviado à IA. O parecer aparece aqui em rascunho quando ficar pronto.')
      await carregar()
    } catch (e) {
      setErroParecer(e instanceof Error ? e.message : String(e))
    } finally {
      setGerando(false)
    }
  }

  const revisar = async (status: 'revisado' | 'descartado') => {
    if (!parecer) return
    setRevisando(true)
    setErroParecer(null)
    try {
      await revisarParecer(parecer.id, status, comentario.trim())
      setComentario('')
      setMsg(status === 'revisado' ? 'Parecer marcado como revisado.' : 'Parecer descartado.')
      await carregar()
    } catch (e) {
      setErroParecer(e instanceof Error ? e.message : String(e))
    } finally {
      setRevisando(false)
    }
  }

  const descreverFonte = (ref: string, fontes: FonteParecer[]) => {
    const f = fontes.find((x) => x.ref === ref)
    const naoAcessivel = f && f.acessivel === false
    let texto = ref
    let link = ''
    if (ref.startsWith('concorrente:'))
      texto = 'Cadastro: ' + (nomePorId[ref.slice(12)] || 'concorrente')
    else if (ref.startsWith('obs:')) texto = 'Observação da equipe'
    else if (ref.startsWith('https://')) {
      link = ref
      texto =
        (f?.tipo === 'biblioteca_anuncios' ? 'Biblioteca de Anúncios' : f?.tipo || 'página') +
        ': ' +
        ref.replace('https://', '')
    }
    return { texto, link, naoAcessivel, quando: f ? ddmm(f.acessado_em) : '' }
  }

  const evento = pareceres?.ultimo_evento || null
  const aguardando =
    evento &&
    (evento.estado === 'pendente' || evento.estado === 'entregue' || evento.estado === 'erro')

  return (
    <div className="flex-1 p-6 md:p-10 space-y-6">
      <CabecalhoTela
        titulo="Concorrentes"
        subtitulo="Concorrentes acompanhados, observações da equipe e o parecer comparativo da IA a cada quinzena (sem monitor contínuo nem raspagem)."
      />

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
            <CardTitle className="text-base">Entrar para ver os concorrentes</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="conc-email">E-mail</Label>
              <Input
                id="conc-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seu.email@haisan.com.br"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="conc-senha">Senha</Label>
              <Input
                id="conc-senha"
                type="password"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                placeholder="••••••••"
              />
            </div>
            {erroAuth && <p className="text-sm text-destructive">{erroAuth}</p>}
            <Button onClick={() => void entrar()} disabled={entrando}>
              {entrando ? 'Entrando…' : 'Entrar'}
            </Button>
          </CardContent>
        </Card>
      )}

      {msg && (
        <p className="rounded-cartao border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">
          {msg}
        </p>
      )}

      {carregando && <EstadoCarregando />}
      {erro && <EstadoErro mensagem={erro} onTentarNovamente={() => void carregar()} />}

      {!carregando && !erro && user && (
        <>
          {/* ---------- concorrentes cadastrados ---------- */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
              <CardTitle className="text-base">Concorrentes acompanhados</CardTitle>
              {podeCadastrar && (
                <Button size="sm" onClick={abrirNovoConc}>
                  Cadastrar concorrente
                </Button>
              )}
            </CardHeader>
            <CardContent className="space-y-3">
              {erroLista && <p className="text-sm text-destructive">{erroLista}</p>}
              {concorrentes.length === 0 && (
                <EstadoVazio
                  titulo="Nenhum concorrente cadastrado"
                  descricao={TEXTO_SEM_CONCORRENTE}
                />
              )}
              {concorrentes.map((c) => (
                <div
                  key={c.id}
                  className={`rounded-cartao border p-3 ${c.ativo ? 'border-border' : 'border-dashed border-border opacity-70'}`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{c.nome}</span>
                    {!c.ativo && <Badge className="bg-gray-200 text-gray-700">Desativado</Badge>}
                    {podeCadastrar && (
                      <span className="ml-auto flex gap-2">
                        <Button size="sm" variant="outline" onClick={() => abrirEditarConc(c)}>
                          Editar
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => void alternarAtivo(c)}>
                          {c.ativo ? 'Desativar' : 'Reativar'}
                        </Button>
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    {LINKS.filter((l) => c[l.campo]).map((l) => (
                      <a
                        key={l.campo}
                        href={c[l.campo]}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary underline underline-offset-2"
                      >
                        {l.rotulo}
                      </a>
                    ))}
                    {LINKS.every((l) => !c[l.campo]) && (
                      <span className="text-muted-foreground">Sem links cadastrados</span>
                    )}
                  </div>
                  {c.observacao && (
                    <p className="mt-1 text-sm text-muted-foreground">{c.observacao}</p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {c.ultima_obs
                      ? `Última observação (${ddmmaaaa(c.ultima_obs.data)} · ${ROTULO_TIPO[c.ultima_obs.tipo] || c.ultima_obs.tipo}): ${c.ultima_obs.texto}`
                      : 'Nenhuma observação registrada.'}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* ---------- parecer da IA ---------- */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
              <CardTitle className="text-base">Parecer comparativo da IA</CardTitle>
              {podeGerar && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void gerar()}
                  disabled={gerando || ativos.length === 0 || pareceres?.ja_gerado_hoje === true}
                  title={
                    ativos.length === 0
                      ? TEXTO_SEM_CONCORRENTE
                      : pareceres?.ja_gerado_hoje
                        ? 'Já gerado hoje — no máximo um por dia'
                        : 'Pede à IA um parecer do período corrente'
                  }
                >
                  {gerando ? 'Pedindo…' : 'Gerar parecer agora'}
                </Button>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              {erroParecer && <p className="text-sm text-destructive">{erroParecer}</p>}
              {pareceres?.aviso_falha && (
                <p className="rounded-cartao border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                  {pareceres.aviso_falha}
                </p>
              )}
              {ativos.length === 0 && (
                <p className="rounded-cartao border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  {TEXTO_SEM_CONCORRENTE}.
                </p>
              )}
              {aguardando && (
                <p className="text-sm text-muted-foreground">
                  Pedido do período {ddmm(evento.periodo_inicio)} a {ddmm(evento.periodo_fim)}{' '}
                  enviado à IA em {ddmm(evento.criado_em)} — aguardando o parecer.
                </p>
              )}
              {!parecer && ativos.length > 0 && !aguardando && (
                <p className="text-sm text-muted-foreground">
                  Nenhum parecer ainda. O parecer chega a cada quinzena fechada, ou use “Gerar
                  parecer agora”.
                </p>
              )}
              {parecer && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className="bg-violet-100 text-violet-800">
                      {parecer.rotulo || ROTULO_IA}
                    </Badge>
                    <Badge className={COR_STATUS[parecer.status] || ''}>
                      {ROTULO_STATUS[parecer.status] || parecer.status}
                    </Badge>
                    <span className="ml-auto text-xs text-muted-foreground">
                      Período {ddmmaaaa(parecer.periodo_inicio)} a {ddmmaaaa(parecer.periodo_fim)} ·
                      gerado em {ddmmaaaa(parecer.gerado_em)}
                    </span>
                  </div>
                  {SECOES.map((s) => {
                    const sec = parecer.secoes?.[s.chave]
                    return (
                      <div key={s.chave} className="rounded-cartao border border-border p-3">
                        <p className="text-sm font-medium">{s.titulo}</p>
                        <p className="mt-1 whitespace-pre-line text-sm">{sec?.texto || '—'}</p>
                        {sec && sec.fontes?.length > 0 && (
                          <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                            {sec.fontes.map((ref) => {
                              const d = descreverFonte(ref, parecer.fontes || [])
                              return (
                                <li key={ref}>
                                  Fonte:{' '}
                                  {d.link ? (
                                    <a
                                      href={d.link}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="underline"
                                    >
                                      {d.texto}
                                    </a>
                                  ) : (
                                    d.texto
                                  )}
                                  {d.naoAcessivel && ` — não acessível em ${d.quando}`}
                                </li>
                              )
                            })}
                          </ul>
                        )}
                      </div>
                    )
                  })}
                  {(parecer.fontes || []).some((f) => !f.acessivel) && (
                    <p className="text-xs text-muted-foreground">
                      Fontes não acessíveis:{' '}
                      {(parecer.fontes || [])
                        .filter((f) => !f.acessivel)
                        .map(
                          (f) =>
                            `${f.ref.replace('https://', '')} (não acessível em ${ddmm(f.acessado_em)})`,
                        )
                        .join('; ')}
                    </p>
                  )}
                  {parecer.status === 'rascunho' && podeRevisar && (
                    <div className="space-y-2 rounded-cartao border border-amber-200 bg-amber-50 p-3">
                      <Label htmlFor="parecer-comentario">Comentário da revisão</Label>
                      <Textarea
                        id="parecer-comentario"
                        rows={2}
                        value={comentario}
                        onChange={(e) => setComentario(e.target.value)}
                        placeholder="O que confere, o que não confere, o que vamos testar"
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="outline"
                          disabled={revisando}
                          onClick={() => void revisar('descartado')}
                        >
                          Descartar
                        </Button>
                        <Button disabled={revisando} onClick={() => void revisar('revisado')}>
                          {revisando ? 'Salvando…' : 'Marcar como revisado'}
                        </Button>
                      </div>
                    </div>
                  )}
                  {parecer.status !== 'rascunho' && (
                    <p className="text-sm text-muted-foreground">
                      {ROTULO_STATUS[parecer.status] || parecer.status} por{' '}
                      {parecer.revisor_nome || 'revisor'} em {ddmmaaaa(parecer.revisado_em)}
                      {parecer.comentario_revisao ? ` — “${parecer.comentario_revisao}”` : ''}
                    </p>
                  )}
                </div>
              )}
              {listaPareceres.length > 1 && (
                <div className="space-y-1">
                  <p className="text-sm font-medium">Histórico de pareceres</p>
                  {listaPareceres.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => setParecerSel(p.id)}
                      className={`flex w-full items-center gap-2 rounded-cartao border px-3 py-1.5 text-left text-sm ${parecer?.id === p.id ? 'border-primary bg-primary/5' : 'border-border'}`}
                    >
                      <span>
                        {ddmmaaaa(p.periodo_inicio)} a {ddmmaaaa(p.periodo_fim)}
                      </span>
                      <Badge className={COR_STATUS[p.status] || ''}>
                        {ROTULO_STATUS[p.status] || p.status}
                      </Badge>
                      <span className="ml-auto text-xs text-muted-foreground">
                        gerado em {ddmmaaaa(p.gerado_em)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* ---------- observações ---------- */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
              <CardTitle className="text-base">Observações da equipe</CardTitle>
              {podeCadastrar && (
                <Button size="sm" onClick={abrirObs} disabled={!user}>
                  Registrar observação
                </Button>
              )}
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setFiltro('todos')}
                  className={`rounded-cartao border px-3 py-1.5 text-sm ${filtro === 'todos' ? 'border-primary bg-primary/5 font-medium' : 'border-border'}`}
                >
                  Todos: <strong>{itens.length}</strong>
                </button>
                {nomesFiltro.map((c) => (
                  <button
                    key={c}
                    onClick={() => setFiltro(filtro === c ? 'todos' : c)}
                    className={`rounded-cartao border px-3 py-1.5 text-sm ${filtro === c ? 'border-primary bg-primary/5 font-medium' : 'border-border'}`}
                  >
                    {c}: <strong>{contagem[c] ?? 0}</strong>
                  </button>
                ))}
              </div>
              {itens.length === 0 && (
                <EstadoVazio
                  titulo="Nenhuma observação ainda"
                  descricao="Registre o que viu de cada concorrente: preço, lançamento, promoção ou produto."
                />
              )}
              {filtrados.map((o) => (
                <div key={o.id} className="rounded-cartao border border-border p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{o.concorrente}</span>
                    <Badge className={COR_TIPO[o.tipo] || ''}>
                      {ROTULO_TIPO[o.tipo] || o.tipo}
                    </Badge>
                    <span className="ml-auto text-xs text-muted-foreground">
                      {(o.data_obs || o.criado_em).slice(0, 10)}
                      {o.canal_visto ? ' · ' + o.canal_visto : ''}
                    </span>
                  </div>
                  <p className="mt-1 text-sm">{o.texto}</p>
                </div>
              ))}
              {itens.length > 0 && filtrados.length === 0 && (
                <p className="text-center text-sm text-muted-foreground">
                  Nenhuma observação desse concorrente.
                </p>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* cadastrar / editar concorrente */}
      <Dialog open={abrirConc} onOpenChange={setAbrirConc}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editandoId ? 'Editar concorrente' : 'Cadastrar concorrente'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="conc-nome">Nome *</Label>
              <Input
                id="conc-nome"
                value={form.nome}
                onChange={(e) => setForm({ ...form, nome: e.target.value })}
              />
            </div>
            {LINKS.map((l) => (
              <div key={l.campo} className="space-y-1">
                <Label htmlFor={'conc-' + l.campo}>{l.rotulo}</Label>
                <Input
                  id={'conc-' + l.campo}
                  value={form[l.campo]}
                  onChange={(e) => setForm({ ...form, [l.campo]: e.target.value })}
                  placeholder="https://"
                />
              </div>
            ))}
            <div className="space-y-1">
              <Label htmlFor="conc-obs">Observação</Label>
              <Textarea
                id="conc-obs"
                rows={2}
                value={form.observacao}
                onChange={(e) => setForm({ ...form, observacao: e.target.value })}
              />
            </div>
            {erroConc && <p className="text-sm text-destructive">{erroConc}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setAbrirConc(false)}>
                Cancelar
              </Button>
              <Button onClick={() => void salvarConc()} disabled={salvandoConc}>
                {salvandoConc ? 'Salvando…' : 'Salvar'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* registrar observação */}
      <Dialog open={abrirCriar} onOpenChange={setAbrirCriar}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registrar observação</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Concorrente</Label>
                <Select value={nConcorrente} onValueChange={setNConcorrente}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {nomesObs.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Tipo</Label>
                <Select value={nTipo} onValueChange={setNTipo}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIPOS_OBS.map((t) => (
                      <SelectItem key={t.valor} value={t.valor}>
                        {t.rotulo}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="obs-texto">O que observou *</Label>
              <Textarea
                id="obs-texto"
                value={nTexto}
                onChange={(e) => setNTexto(e.target.value)}
                rows={3}
                placeholder="Ex.: Poltrona hidráulica a R$ 890 no site"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="obs-canal">Onde viu</Label>
                <Input
                  id="obs-canal"
                  value={nCanal}
                  onChange={(e) => setNCanal(e.target.value)}
                  placeholder="site, instagram, loja…"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="obs-data">Data</Label>
                <Input
                  id="obs-data"
                  type="date"
                  value={nData}
                  onChange={(e) => setNData(e.target.value)}
                />
              </div>
            </div>
            {erroCriar && <p className="text-sm text-destructive">{erroCriar}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setAbrirCriar(false)}>
                Cancelar
              </Button>
              <Button onClick={() => void criar()} disabled={criando}>
                {criando ? 'Registrando…' : 'Registrar'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
