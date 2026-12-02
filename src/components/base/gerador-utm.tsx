import { useMemo, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

/**
 * Gerador de link com UTM (02/12/2026, consultor).
 *
 * Gera os dois links que a agência e a gestão precisam:
 *   1. o link do site/página com as UTMs (para o anúncio do Google, posts, bio);
 *   2. o link do WhatsApp (wa.me) cuja mensagem pronta leva o link do site com
 *      as UTMs — é isso que o sistema lê para gravar no lead a origem e a
 *      campanha (cron crm_utm_campanha: procura `utm_` na mensagem de entrada).
 *
 * Só monta texto no navegador: não grava nada no servidor.
 */
const FONTES = [
  { v: 'google', r: 'Google (anúncio)', meio: 'cpc' },
  { v: 'facebook', r: 'Facebook (anúncio)', meio: 'cpc' },
  { v: 'instagram', r: 'Instagram (anúncio)', meio: 'cpc' },
  { v: 'instagram', r: 'Instagram (orgânico: bio, post, story)', meio: 'organico' },
  { v: 'site', r: 'Site (botão ou banner)', meio: 'site' },
  { v: 'email', r: 'E-mail', meio: 'email' },
  { v: 'outro', r: 'Outro', meio: 'outro' },
]

function limpar(v: string) {
  return v
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

export function GeradorUtm() {
  const [site, setSite] = useState('')
  const [indiceFonte, setIndiceFonte] = useState(0)
  const [meio, setMeio] = useState(FONTES[0].meio)
  const [campanha, setCampanha] = useState('')
  const [conteudo, setConteudo] = useState('')
  const [numero, setNumero] = useState('')
  const [mensagem, setMensagem] = useState('Olá! Quero saber mais.')
  const [copiado, setCopiado] = useState('')

  const fonte = FONTES[indiceFonte]

  const linkSite = useMemo(() => {
    let base = site.trim()
    if (base === '') return ''
    if (!/^https?:\/\//i.test(base)) base = 'https://' + base
    const params = new URLSearchParams()
    params.set('utm_source', fonte.v)
    if (limpar(meio) !== '') params.set('utm_medium', limpar(meio))
    if (limpar(campanha) !== '') params.set('utm_campaign', limpar(campanha))
    if (limpar(conteudo) !== '') params.set('utm_content', limpar(conteudo))
    return base + (base.includes('?') ? '&' : '?') + params.toString()
  }, [site, fonte, meio, campanha, conteudo])

  const linkWhats = useMemo(() => {
    let dig = numero.replace(/\D/g, '')
    if (dig === '' || linkSite === '') return ''
    if (dig.length === 10 || dig.length === 11) dig = '55' + dig
    const texto = (mensagem.trim() || 'Olá!') + ' ' + linkSite
    return 'https://wa.me/' + dig + '?text=' + encodeURIComponent(texto)
  }, [numero, mensagem, linkSite])

  const copiar = async (qual: string, valor: string) => {
    try {
      await navigator.clipboard.writeText(valor)
      setCopiado(qual)
      setTimeout(() => setCopiado(''), 2000)
    } catch {
      setCopiado('')
    }
  }

  const faltaCampanha = limpar(campanha) === ''

  return (
    <Card data-tour="utm">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Gerador de link com UTM</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          Preencha e copie. Use o link do site nos anúncios e posts, e o link do WhatsApp no botão
          de WhatsApp do site e dos anúncios do Google: assim o sistema grava em cada cliente de
          qual campanha ele veio.
        </p>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1">
            <label className="text-xs font-medium" htmlFor="utm-site">
              Página de destino (site)
            </label>
            <Input
              id="utm-site"
              placeholder="haisan.com.br/moveis-planejados"
              value={site}
              onChange={(e) => setSite(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium" htmlFor="utm-fonte">
              De onde vem
            </label>
            <select
              id="utm-fonte"
              value={indiceFonte}
              onChange={(e) => {
                const i = Number(e.target.value)
                setIndiceFonte(i)
                setMeio(FONTES[i].meio)
              }}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              {FONTES.map((f, i) => (
                <option key={f.r} value={i}>
                  {f.r}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium" htmlFor="utm-campanha">
              Nome da campanha
            </label>
            <Input
              id="utm-campanha"
              placeholder="Ex.: Cozinhas dezembro"
              value={campanha}
              onChange={(e) => setCampanha(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium" htmlFor="utm-meio">
              Meio (opcional)
            </label>
            <Input id="utm-meio" value={meio} onChange={(e) => setMeio(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium" htmlFor="utm-conteudo">
              Anúncio ou peça (opcional)
            </label>
            <Input
              id="utm-conteudo"
              placeholder="Ex.: video-cozinha-1"
              value={conteudo}
              onChange={(e) => setConteudo(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium" htmlFor="utm-numero">
              WhatsApp que recebe (com DDD)
            </label>
            <Input
              id="utm-numero"
              placeholder="(41) 99999-0000"
              value={numero}
              onChange={(e) => setNumero(e.target.value)}
            />
          </div>
          <div className="space-y-1 md:col-span-2">
            <label className="text-xs font-medium" htmlFor="utm-msg">
              Mensagem pronta do cliente
            </label>
            <Input id="utm-msg" value={mensagem} onChange={(e) => setMensagem(e.target.value)} />
          </div>
        </div>

        {faltaCampanha && (
          <p className="text-amber-700">
            Dê um nome à campanha: sem ele o lead chega sem campanha.
          </p>
        )}

        <div className="space-y-2">
          <ResultadoLink
            titulo="Link do site"
            valor={linkSite}
            vazio="Preencha a página de destino."
            copiado={copiado === 'site'}
            onCopiar={() => void copiar('site', linkSite)}
          />
          <ResultadoLink
            titulo="Link do WhatsApp"
            valor={linkWhats}
            vazio="Preencha a página e o número do WhatsApp."
            copiado={copiado === 'whats'}
            onCopiar={() => void copiar('whats', linkWhats)}
          />
        </div>
      </CardContent>
    </Card>
  )
}

function ResultadoLink(props: {
  titulo: string
  valor: string
  vazio: string
  copiado: boolean
  onCopiar: () => void
}) {
  return (
    <div className="rounded-md border bg-muted/40 p-3">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="font-medium">{props.titulo}</span>
        <Button size="sm" variant="outline" disabled={props.valor === ''} onClick={props.onCopiar}>
          {props.copiado ? 'Copiado ✓' : 'Copiar'}
        </Button>
      </div>
      <p className="break-all text-xs text-muted-foreground">
        {props.valor === '' ? props.vazio : props.valor}
      </p>
    </div>
  )
}
