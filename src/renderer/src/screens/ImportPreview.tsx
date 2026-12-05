import type { ReactNode } from 'react'
import type { ImportSummary } from '../../../shared/types'
import { ErrorBox } from '../ErrorBox'
import { useRequest } from '../useRequest'

type Props = {
  summary: ImportSummary
  notice: ReactNode
  onSaved: (courseId: string) => void
  /** Quem chama descarta o rascunho. */
  onCancel: () => void
  onSessionExpired: () => void
}

const STRATEGY: Record<ImportSummary['strategy'], string> = {
  guide: 'guia',
  captions: 'legendas',
  chronological: 'ordem cronológica'
}

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

export function ImportPreview(props: Props): React.JSX.Element {
  const { summary, notice, onSaved, onCancel, onSessionExpired } = props
  const request = useRequest()
  // sem rascunho ou já importado, importar de novo não adianta
  const dead = request.error && request.error.action === 'none'

  function save(): void {
    void request.run(async () => onSaved(await window.api.import.save(summary.draftId)))
  }

  return (
    <main>
      <h1>{summary.title}</h1>
      <p>
        {count(summary.modules, 'módulo', 'módulos')} · {count(summary.lessons, 'aula', 'aulas')} ·{' '}
        {summary.unassigned} sem módulo · {count(summary.materials, 'material', 'materiais')}
      </p>
      <p>Organização: {STRATEGY[summary.strategy]}</p>
      {notice}
      <ErrorBox request={request} onRetry={save} onLogin={onSessionExpired} />
      <nav>
        {!dead && (
          <button type="button" disabled={request.busy} onClick={save}>
            {request.busy ? 'Importando…' : 'Importar'}
          </button>
        )}
        <button type="button" disabled={request.busy} onClick={onCancel}>
          {dead ? 'Voltar à lista' : 'Cancelar'}
        </button>
      </nav>
    </main>
  )
}
