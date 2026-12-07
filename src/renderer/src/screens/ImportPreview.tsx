import { useState, type ReactNode } from 'react'
import type { ImportSummary } from '../../../shared/types'
import { ChatAvatar } from '../components/ChatAvatar'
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

export function ImportPreview(props: Props): React.JSX.Element {
  const { summary, notice, onSaved, onCancel, onSessionExpired } = props
  const request = useRequest()
  const [includeExtras, setIncludeExtras] = useState(false)
  // sem rascunho ou já importado, importar de novo não adianta
  const dead = request.error && request.error.action === 'none'

  function save(): void {
    void request.run(async () =>
      onSaved(await window.api.import.save(summary.draftId, { includeExtras }))
    )
  }

  return (
    <div className="import import-narrow">
      <div className="import-head">
        <ChatAvatar id={summary.draftId} title={summary.title} src={summary.coverDataUrl} large />
        <h1 className="import-title">{summary.title}</h1>
      </div>
      <div role="status" className="dim">
        Organização: <strong className="strong">{STRATEGY[summary.strategy]}</strong>
      </div>
      <div className="bento import-stats">
        <div className="gb glass stat">
          <div className="stat-number">{summary.modules}</div>
          {summary.modules === 1 ? 'módulo' : 'módulos'}
        </div>
        <div className="gb glass stat">
          <div className="stat-number stat-big">{summary.lessons}</div>
          {summary.lessons === 1 ? 'aula' : 'aulas'}
        </div>
        <div className="gb glass stat">
          <div className="stat-number amber">{summary.unassigned}</div>
          sem módulo
        </div>
        <div className="gb glass stat">
          <div className="stat-number">{summary.materials}</div>
          {summary.materials === 1 ? 'material' : 'materiais'}
        </div>
      </div>
      {summary.extras.length > 0 && (
        <section role="status" className="gb glass import-extras">
          <p>
            <strong className="strong">
              {summary.extras.length === 1
                ? '1 mensagem fora do curso'
                : `${summary.extras.length} mensagens fora do curso`}
            </strong>{' '}
            (provável propaganda no fim do chat):
          </p>
          <ul>
            {summary.extras.map((extra) => (
              <li key={extra.messageId}>{extra.title}</li>
            ))}
          </ul>
          <label>
            <input
              type="checkbox"
              checked={includeExtras}
              disabled={request.busy}
              onChange={(e) => setIncludeExtras(e.target.checked)}
            />{' '}
            Incluir como aulas sem módulo
          </label>
        </section>
      )}
      {notice}
      <ErrorBox request={request} onRetry={save} onLogin={onSessionExpired} />
      <div className="import-actions">
        {!dead && (
          <button type="button" className="btn-primary" disabled={request.busy} onClick={save}>
            {request.busy ? 'Importando…' : 'Importar'}
          </button>
        )}
        <button type="button" className="btn-ghost" disabled={request.busy} onClick={onCancel}>
          {dead ? 'Voltar à lista' : 'Cancelar'}
        </button>
      </div>
    </div>
  )
}
