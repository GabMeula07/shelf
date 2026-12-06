import { useEffect, useRef, useState } from 'react'
import type { ChatSummary } from '../../../shared/api'
import type { ImportSummary } from '../../../shared/types'
import { ErrorBox } from '../ErrorBox'
import { describeError, errorCode, type ErrorInfo } from '../errors/messages'
import { FloodNotice } from '../FloodNotice'
import { latest, type Latest } from '../latest'
import { filterByTitle } from '../search'
import { watchStall, type StallWatch } from '../stall-watch'
import { ImportPreview } from './ImportPreview'

// Sai da importação: nada do que ainda vier chega à tela, e o main descarta o rascunho.
function leaveImport(picks: Latest): void {
  picks.invalidate()
  // sem tela para avisar; o rascunho só vive na memória do processo principal
  window.api.import.cancel().catch(() => {})
}

type Props = {
  onBack: () => void
  onImported: (courseId: string) => void
  onSessionExpired: () => void
}

type Step =
  | { name: 'list' }
  | { name: 'analyzing'; chat: ChatSummary; fetched: number; error: ErrorInfo | null }
  | { name: 'preview'; summary: ImportSummary }

export function ChatPicker({ onBack, onImported, onSessionExpired }: Props): React.JSX.Element {
  const [chats, setChats] = useState<ChatSummary[] | null>(null)
  const [listError, setListError] = useState<ErrorInfo | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [step, setStep] = useState<Step>({ name: 'list' })
  const [wait, setWait] = useState<number | null>(null)
  // só a análise mais recente chega à tela
  const picks = useRef(latest())
  const [stalled, setStalled] = useState(false)
  const stall = useRef<StallWatch | null>(null)

  useEffect(() => {
    let current = true
    window.api.chats.list().then(
      (list) => {
        if (!current) return
        setChats(list)
        setWait(null)
      },
      (error) => {
        if (!current) return
        setListError(describeError(errorCode(error)))
        setWait(null)
      }
    )
    return () => {
      current = false
    }
  }, [attempt])

  useEffect(() => {
    const own = picks.current
    const offProgress = window.api.import.onProgress((fetched) => {
      setWait(null)
      stall.current?.progress()
      setStep((now) => (now.name === 'analyzing' ? { ...now, fetched } : now))
    })
    const offFloodWait = window.api.import.onFloodWait(setWait)
    return () => {
      offProgress()
      offFloodWait()
      stall.current?.stop()
      // saída por qualquer caminho: o rascunho (ou o que ainda vier) é descartado
      leaveImport(own)
    }
  }, [])

  // Começa no clique, não num efeito: o StrictMode analisaria o chat duas vezes.
  function analyze(chat: ChatSummary): void {
    // o main cancela a análise anterior e descarta o rascunho dela
    const isCurrent = picks.current.begin()
    setWait(null)
    stall.current?.stop()
    stall.current = watchStall(setStalled)
    setStep({ name: 'analyzing', chat, fetched: 0, error: null })
    window.api.import.analyze(chat).then(
      (summary) => {
        if (!isCurrent()) return
        stall.current?.stop()
        setWait(null)
        setStep({ name: 'preview', summary })
      },
      (failure) => {
        // CANCELLED: a análise foi trocada por outra ou abandonada, não é um erro
        if (!isCurrent() || errorCode(failure) === 'CANCELLED') return
        stall.current?.stop()
        setWait(null)
        const error = describeError(errorCode(failure))
        setStep((now) => (now.name === 'analyzing' ? { ...now, error } : now))
      }
    )
  }

  function toList(): void {
    leaveImport(picks.current)
    stall.current?.stop()
    setWait(null)
    setStep({ name: 'list' })
  }

  function reload(): void {
    setListError(null)
    setAttempt((n) => n + 1)
  }

  if (step.name === 'preview') {
    return (
      <ImportPreview
        summary={step.summary}
        notice={<FloodNotice seconds={wait} />}
        onSaved={onImported}
        onCancel={toList}
        onSessionExpired={onSessionExpired}
      />
    )
  }

  if (step.name === 'analyzing') {
    const { chat, fetched, error } = step
    return (
      <main>
        <h1>{chat.title}</h1>
        {error ? (
          <>
            <ErrorBox
              request={{ error, busy: false }}
              onRetry={() => analyze(chat)}
              onLogin={onSessionExpired}
            />
            <nav>
              <button type="button" onClick={toList}>
                Voltar à lista
              </button>
            </nav>
          </>
        ) : (
          <>
            {/* o total de mensagens não é conhecido: barra indeterminada */}
            <progress aria-label="Lendo o histórico" />
            <p>{fetched} mensagens lidas</p>
            <FloodNotice seconds={wait} stalled={stalled} />
            <nav>
              <button type="button" onClick={toList}>
                Cancelar
              </button>
            </nav>
          </>
        )}
      </main>
    )
  }

  const found = chats && filterByTitle(chats, query)

  return (
    <main>
      <h1>Importar curso</h1>
      <nav>
        <button type="button" onClick={onBack}>
          Voltar à biblioteca
        </button>
      </nav>
      {listError ? (
        <ErrorBox
          request={{ error: listError, busy: false }}
          onRetry={reload}
          onLogin={onSessionExpired}
        />
      ) : !found ? (
        <>
          <p>Carregando conversas…</p>
          <FloodNotice seconds={wait} />
        </>
      ) : (
        <>
          <label>
            Buscar por nome
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {found.length === 0 && (
            <p>{query.trim() ? 'Nenhum chat com esse nome.' : 'Nenhum canal ou grupo.'}</p>
          )}
          <ul className="chats">
            {found.map((chat) => (
              <li key={`${chat.peer.kind}:${chat.peer.id}`}>
                <button type="button" onClick={() => analyze(chat)}>
                  <span>{chat.title}</span>
                  <small>{chat.kind === 'channel' ? 'canal' : 'grupo'}</small>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  )
}
