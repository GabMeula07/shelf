import type { Request } from './useRequest'

type Props = {
  request: Request
  onRestart?: () => void
  onSetup?: () => void
  /** Substitui a repetição do último pedido. */
  onRetry?: () => void
}

export function ErrorBox({
  request,
  onRestart,
  onSetup,
  onRetry
}: Props): React.JSX.Element | null {
  const { error, busy } = request
  if (!error) return null
  const button = {
    retry: { label: 'Tentar de novo', onClick: onRetry ?? request.retry },
    restart: onRestart && { label: 'Recomeçar', onClick: onRestart },
    setup: onSetup && { label: 'Corrigir credenciais', onClick: onSetup },
    none: undefined
  }[error.action]

  return (
    <div className="error" role="alert">
      <p>{error.message}</p>
      {button && (
        <button type="button" disabled={busy} onClick={button.onClick}>
          {button.label}
        </button>
      )}
    </div>
  )
}
