/**
 * Permissões da sessão para as TELAS (SPEC-4-003, 23/11).
 *
 * A rota /backend/v1/wa/sessao devolve `pode` (as ações dos grants ativos) e
 * `papeis`. Botão que grava só aparece quando a sessão traz a ação de gravação
 * correspondente — a agência (só leitura) não vê nenhum botão de criar, editar,
 * aprovar, arquivar, marcar ou pedir análise. Quem decide de verdade continua
 * sendo o servidor (403); aqui só se evita oferecer o que vai ser recusado.
 * Cargo de gestão (`management`/`gestao`) vê todos os botões, como no servidor.
 */
import { useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'

type SessaoPode = { pode?: string[]; papeis?: string[] }

let cache: Promise<SessaoPode> | null = null
let cacheToken = ''

function carregarSessao(): Promise<SessaoPode> {
  const token = String(pb.authStore.token || '')
  if (!cache || token !== cacheToken) {
    cacheToken = token
    cache = (pb.send('/backend/v1/wa/sessao', { method: 'GET' }) as Promise<SessaoPode>).catch(
      () => {
        cache = null
        return {}
      },
    )
  }
  return cache
}

export function usePode() {
  const [sessao, setSessao] = useState<SessaoPode | null>(null)
  useEffect(() => {
    let vivo = true
    void carregarSessao().then((s) => {
      if (vivo) setSessao(s || {})
    })
    return () => {
      vivo = false
    }
  }, [])
  const acoes = Array.isArray(sessao?.pode) ? (sessao?.pode as string[]) : []
  const papeis = Array.isArray(sessao?.papeis) ? (sessao?.papeis as string[]) : []
  const gestao = papeis.includes('management') || papeis.includes('gestao')
  /** true se a sessão tem QUALQUER uma das ações (ou é cargo de gestão) */
  const podeAcao = (...lista: string[]) => gestao || lista.some((a) => acoes.includes(a))
  /** true só se a sessão tem exatamente esta ação (sem atalho de cargo) */
  const temAcao = (acao: string) => acoes.includes(acao)
  return { podeAcao, temAcao, carregado: sessao !== null }
}
