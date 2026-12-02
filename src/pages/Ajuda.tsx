import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { CabecalhoTela } from '@/components/base/visual'
import { SECOES_AJUDA } from '@/lib/ajuda-conteudo'

/**
 * Ajuda (02/12/2026, consultor): o manual do sistema dentro dele, por área,
 * com busca e o botão para refazer o tour guiado. O conteúdo fica em
 * src/lib/ajuda-conteudo.ts (só texto).
 */
export default function Ajuda() {
  const [busca, setBusca] = useState('')
  const [aberta, setAberta] = useState<string>('primeiros-passos')

  const secoes = useMemo(() => {
    const q = busca
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .trim()
    if (q === '') return SECOES_AJUDA
    return SECOES_AJUDA.filter((s) =>
      [s.titulo, s.resumo, s.publico, ...(s.passos || []), ...(s.dicas || [])]
        .join(' ')
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .includes(q),
    )
  }, [busca])

  return (
    <div className="space-y-4 p-4 md:p-6">
      <CabecalhoTela
        titulo="Ajuda"
        subtitulo="Como usar cada parte do sistema, quem pode usar e o passo a passo."
      />

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          placeholder="Buscar na ajuda (ex.: senha, etiqueta, UTM)"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          className="sm:max-w-sm"
        />
        <Button variant="outline" onClick={() => window.dispatchEvent(new Event('tour:abrir'))}>
          Refazer o tour
        </Button>
      </div>

      {secoes.length === 0 && (
        <p className="text-sm text-muted-foreground">Nada encontrado para essa busca.</p>
      )}

      <div className="space-y-3">
        {secoes.map((s) => {
          const exp = aberta === s.id || busca.trim() !== ''
          return (
            <Card key={s.id} id={'ajuda-' + s.id}>
              <CardHeader className="pb-2">
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-2 text-left"
                  onClick={() => setAberta(exp && busca.trim() === '' ? '' : s.id)}
                  aria-expanded={exp}
                >
                  <CardTitle className="text-base">{s.titulo}</CardTitle>
                  <span className="text-xs text-muted-foreground">{exp ? 'fechar' : 'abrir'}</span>
                </button>
                <p className="text-xs text-muted-foreground">Quem usa: {s.publico}</p>
              </CardHeader>
              {exp && (
                <CardContent className="space-y-3 text-sm">
                  <p>{s.resumo}</p>
                  {s.passos && s.passos.length > 0 && (
                    <div>
                      <p className="mb-1 font-medium">Passo a passo</p>
                      <ol className="list-decimal space-y-1 pl-5">
                        {s.passos.map((p) => (
                          <li key={p}>{p}</li>
                        ))}
                      </ol>
                    </div>
                  )}
                  {s.dicas && s.dicas.length > 0 && (
                    <div>
                      <p className="mb-1 font-medium">Bom saber</p>
                      <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                        {s.dicas.map((d) => (
                          <li key={d}>{d}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {s.rota && (
                    <Link
                      to={s.rota}
                      className="inline-block text-sm font-medium text-primary hover:underline"
                    >
                      Abrir esta tela →
                    </Link>
                  )}
                </CardContent>
              )}
            </Card>
          )
        })}
      </div>
    </div>
  )
}
