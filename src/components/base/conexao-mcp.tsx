import { useCallback, useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

/**
 * Conexão MCP (02/12/2026, consultor).
 *
 * Gera e revoga os tokens que deixam um assistente de IA (Maestro, Claude ou
 * outro cliente MCP) operar o sistema pelo endereço /backend/v1/mcp. O token
 * age com as permissões e a empresa de quem o gerou. O servidor confere quem
 * pode gerar (gestão); aqui só se mostra o que ele devolve.
 */
type Token = {
  id: string
  nome: string
  prefixo: string
  pessoa: string
  criado_em: string
  ultimo_uso_em: string
}

function data(v: string) {
  if (!v) return '—'
  const d = new Date(v.replace(' ', 'T'))
  return isNaN(d.getTime()) ? '—' : d.toLocaleString('pt-BR')
}

export function ConexaoMcp() {
  const [tokens, setTokens] = useState<Token[]>([])
  const [nome, setNome] = useState('Maestro')
  const [novo, setNovo] = useState('')
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [copiado, setCopiado] = useState('')

  const endereco = window.location.origin + '/backend/v1/mcp'

  const carregar = useCallback(async () => {
    try {
      const r = await pb.send('/backend/v1/mcp/tokens', { method: 'GET' })
      setTokens((r && r.tokens) || [])
    } catch {
      setTokens([])
    }
  }, [])

  useEffect(() => {
    void carregar()
  }, [carregar])

  const gerar = async () => {
    setErro('')
    setOcupado(true)
    try {
      const r = await pb.send('/backend/v1/mcp/tokens', {
        method: 'POST',
        body: { nome: nome.trim() || 'Assistente' },
      })
      if (r && r.ok && r.token) {
        setNovo(String(r.token))
        void carregar()
      } else setErro((r && r.erro) || 'Não consegui gerar o token.')
    } catch (e: unknown) {
      const dados = (e as { response?: { erro?: string } })?.response
      setErro((dados && dados.erro) || 'Não consegui gerar o token.')
    } finally {
      setOcupado(false)
    }
  }

  const revogar = async (id: string) => {
    setOcupado(true)
    try {
      await pb.send('/backend/v1/mcp/tokens/' + id + '/revogar', { method: 'POST' })
      void carregar()
    } catch {
      setErro('Não consegui revogar agora.')
    } finally {
      setOcupado(false)
    }
  }

  const copiar = async (qual: string, valor: string) => {
    try {
      await navigator.clipboard.writeText(valor)
      setCopiado(qual)
      setTimeout(() => setCopiado(''), 2000)
    } catch {
      setCopiado('')
    }
  }

  const configuracao = JSON.stringify(
    {
      mcpServers: {
        'sistema-haisan': {
          type: 'http',
          url: endereco,
          headers: { Authorization: 'Bearer ' + (novo || '<seu token>') },
        },
      },
    },
    null,
    2,
  )

  return (
    <Card data-tour="mcp">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Conexão MCP (assistente de IA)</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          Gere um token para o Maestro (ou outro assistente) operar o sistema: ver e atualizar
          clientes, ler conversas, ver o que precisa de ação e as métricas. Ele age com as mesmas
          permissões e a mesma empresa de quem gerou o token. Trate o token como senha.
        </p>
        <div className="rounded-md border bg-muted/40 p-3">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="font-medium">Endereço do MCP</span>
            <Button size="sm" variant="outline" onClick={() => void copiar('url', endereco)}>
              {copiado === 'url' ? 'Copiado ✓' : 'Copiar'}
            </Button>
          </div>
          <p className="break-all text-xs text-muted-foreground">{endereco}</p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={nome}
            maxLength={60}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Nome do token (ex.: Maestro)"
            className="sm:max-w-xs"
          />
          <Button onClick={() => void gerar()} disabled={ocupado}>
            Gerar token
          </Button>
        </div>
        {erro && <p className="text-destructive">{erro}</p>}

        {novo && (
          <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3">
            <p className="font-medium text-amber-900">
              Copie agora: este token não aparece de novo.
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 break-all rounded bg-background px-2 py-1 text-xs">
                {novo}
              </code>
              <Button size="sm" variant="outline" onClick={() => void copiar('tok', novo)}>
                {copiado === 'tok' ? 'Copiado ✓' : 'Copiar'}
              </Button>
            </div>
            <p className="text-xs text-amber-900">Configuração para colar no assistente:</p>
            <pre className="overflow-x-auto rounded bg-background p-2 text-xs">{configuracao}</pre>
            <Button size="sm" variant="outline" onClick={() => void copiar('cfg', configuracao)}>
              {copiado === 'cfg' ? 'Copiado ✓' : 'Copiar configuração'}
            </Button>
          </div>
        )}

        <div>
          <p className="mb-1 font-medium">Tokens ativos</p>
          {tokens.length === 0 && <p className="text-muted-foreground">Nenhum token ativo.</p>}
          <ul className="space-y-2">
            {tokens.map((t) => (
              <li
                key={t.id}
                className="flex flex-col gap-1 rounded-md border p-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <span>
                  <strong>{t.nome}</strong> · {t.prefixo}… · {t.pessoa || '—'}
                  <span className="block text-xs text-muted-foreground">
                    criado {data(t.criado_em)} · último uso {data(t.ultimo_uso_em)}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={ocupado}
                  onClick={() => void revogar(t.id)}
                >
                  Revogar
                </Button>
              </li>
            ))}
          </ul>
        </div>
      </CardContent>
    </Card>
  )
}
