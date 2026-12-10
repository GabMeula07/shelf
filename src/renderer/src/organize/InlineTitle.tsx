import { Pencil } from 'lucide-react'
import { useRef, useState } from 'react'
import { MAX_TITLE_LENGTH, normalizeTitle } from '../../../shared/titles'
import { restoreFocusAfterKey } from '../lib/focus'

type Props = {
  value: string
  /** O que se renomeia, para os leitores de tela: "aula 01 O que é Python". */
  label: string
  /** O número do item, mostrado fora do campo: só o título se edita. */
  prefix?: string | null
  onCommit: (title: string) => void
}

/** O título como botão; o clique o troca por um campo. Enter e sair do campo confirmam, Esc cancela. */
export function InlineTitle({ value, label, prefix, onCommit }: Props): React.JSX.Element {
  const [draft, setDraft] = useState<string | null>(null)
  // Enter e o blur que vem logo depois não podem confirmar duas vezes
  const settled = useRef(false)
  const trigger = useRef<HTMLButtonElement>(null)

  function finish(commit: boolean, key?: 'Enter' | 'Escape'): void {
    if (settled.current || draft === null) return
    settled.current = true
    const clean = normalizeTitle(draft)
    setDraft(null)
    // vazio ou igual ao atual: nada a gravar, o título anterior continua
    if (commit && clean !== null && clean !== value) onCommit(clean)
    if (key) restoreFocusAfterKey(key, () => trigger.current)
  }

  return (
    <span className="inline-title">
      {prefix && <span className="mono faint">{prefix}</span>}
      {draft === null ? (
        <button
          ref={trigger}
          type="button"
          className="inline-title-btn"
          aria-label={`Renomear ${label}`}
          onClick={() => {
            settled.current = false
            setDraft(value)
          }}
        >
          <span className="inline-title-text">{value}</span>
          <Pencil size={14} aria-hidden />
        </button>
      ) : (
        <input
          className="inline-title-input"
          aria-label={`Novo título de ${label}`}
          value={draft}
          maxLength={MAX_TITLE_LENGTH}
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => finish(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              finish(true, 'Enter')
            } else if (e.key === 'Escape') {
              e.preventDefault()
              finish(false, 'Escape')
            }
          }}
        />
      )}
    </span>
  )
}
