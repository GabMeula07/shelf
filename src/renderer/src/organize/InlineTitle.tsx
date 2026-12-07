import { Pencil } from 'lucide-react'
import { useRef, useState } from 'react'
import { normalizeTitle } from '../../../shared/titles'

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

  function finish(commit: boolean): void {
    if (settled.current || draft === null) return
    settled.current = true
    const clean = normalizeTitle(draft)
    setDraft(null)
    // vazio ou igual ao atual: nada a gravar, o título anterior continua
    if (commit && clean !== null && clean !== value) onCommit(clean)
  }

  return (
    <span className="inline-title">
      {prefix && <span className="mono faint">{prefix}</span>}
      {draft === null ? (
        <button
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
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => finish(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') finish(true)
            else if (e.key === 'Escape') finish(false)
          }}
        />
      )}
    </span>
  )
}
