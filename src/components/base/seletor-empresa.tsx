import { useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/**
 * Seletor de empresa no topo (CA-3-90, SPEC-3-017) + "Nova empresa" (02/12).
 *
 * **A regra do consultor (aval 10/11):** funcionário é de **uma** empresa só e
 * não vê seletor nenhum. **Só os donos** trocam de empresa aqui.
 *
 * **Como funciona:** a escolha vai no header `X-Empresa` de toda chamada. O
 * servidor confere o grant e devolve **403** se a pessoa não tem a empresa —
 * então esconder o seletor é conforto, a trava de verdade está no backend.
 *
 * **Nova empresa (02/12):** só os donos veem o botão. Cria a empresa pelo
 * servidor (POST /backend/v1/empresas, que confere de novo se é dono), troca
 * para ela e recarrega. Depois o dono cadastra as pessoas em Acessos.
 */
type Empresa = { id: string; nome: string; apelido: string }

export function SeletorEmpresa() {
  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [ativa, setAtiva] = useState('')
  const [ehDono, setEhDono] = useState(false)
  const [abrir, setAbrir] = useState(false)
  const [nome, setNome] = useState('')
  const [cnpj, setCnpj] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  useEffect(() => {
    let vivo = true
    ;(async () => {
      try {
        const r = await pb.send('/backend/v1/empresas', { method: 'GET' })
        if (!vivo) return
        setEmpresas(r.empresas || [])
        setAtiva(r.ativa || '')
        setEhDono(r.eh_dono === true)
      } catch {
        // sem permissão ou offline: não mostra o seletor
      }
    })()
    return () => {
      vivo = false
    }
  }, [])

  // só o dono vê o seletor e o botão de nova empresa
  if (!ehDono) return null

  const trocar = (id: string) => {
    setAtiva(id)
    try {
      localStorage.setItem('empresa_ativa', id)
    } catch {
      /* ignore */
    }
    // recarrega para todas as telas refazerem as chamadas com o header novo
    window.location.reload()
  }

  const criar = async () => {
    setErro('')
    if (nome.trim().length < 2) {
      setErro('Informe o nome da empresa.')
      return
    }
    setSalvando(true)
    try {
      const r = await pb.send('/backend/v1/empresas', {
        method: 'POST',
        body: { nome: nome.trim(), cnpj: cnpj.trim() },
      })
      if (r && r.ok && r.empresa && r.empresa.id) {
        trocar(String(r.empresa.id))
        return
      }
      setErro((r && r.erro) || 'Não consegui criar a empresa.')
    } catch (e: unknown) {
      const dados = (e as { response?: { erro?: string } })?.response
      setErro((dados && dados.erro) || 'Não consegui criar a empresa.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="flex flex-col gap-1.5" data-tour="empresa">
      {empresas.length >= 2 && (
        <label className="flex items-center gap-1.5 text-xs">
          <span className="sr-only">Empresa ativa</span>
          <select
            value={ativa}
            onChange={(e) => trocar(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-2 py-1 text-xs font-medium"
            title="Trocar de empresa (só os donos veem)"
          >
            {empresas.map((e) => (
              <option key={e.id} value={e.id}>
                {e.apelido || e.nome}
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        type="button"
        onClick={() => {
          setNome('')
          setCnpj('')
          setErro('')
          setAbrir(true)
        }}
        className="self-start rounded-md px-1 text-xs font-medium text-primary hover:underline"
      >
        + Nova empresa
      </button>

      <Dialog open={abrir} onOpenChange={(v) => !salvando && setAbrir(v)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova empresa do grupo</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              A empresa nasce vazia e com o atendimento automático desligado. Depois de criar, o
              sistema troca para ela: cadastre as pessoas em Acessos e os números em Números. Cada
              pessoa só vê a própria empresa.
            </p>
            <div className="space-y-1">
              <label className="text-xs font-medium" htmlFor="nova-empresa-nome">
                Nome da empresa
              </label>
              <Input
                id="nova-empresa-nome"
                value={nome}
                maxLength={80}
                placeholder="Ex.: Haisan Móveis Curitiba"
                onChange={(e) => setNome(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium" htmlFor="nova-empresa-cnpj">
                CNPJ (opcional)
              </label>
              <Input
                id="nova-empresa-cnpj"
                value={cnpj}
                maxLength={18}
                placeholder="00.000.000/0000-00"
                onChange={(e) => setCnpj(e.target.value)}
              />
            </div>
            {erro && <p className="text-destructive">{erro}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setAbrir(false)} disabled={salvando}>
                Cancelar
              </Button>
              <Button onClick={() => void criar()} disabled={salvando}>
                {salvando ? 'Criando…' : 'Criar empresa'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
