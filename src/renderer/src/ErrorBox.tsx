import type { Request } from './useRequest'

type Props = {
  request: Pick<Request, 'error' | 'busy'>
  /** Formulário que "tentar de novo" reenvia, com os valores atuais. */
  formId?: string
  /** "Tentar de novo" fora de um formulário. */
  onRetry?: () => void
  onLogin?: () => void
  onRestart?: () => void
  onSetup?: () => void
}

export function ErrorBox(props: Props): React.JSX.Element | null {
  const { request, formId, onRetry, onLogin, onRestart, onSetup } = props
  const { error, busy } = request
  if (!error) return null
  const button = {
    retry: {
      label: 'Tentar de novo',
      type: onRetry ? ('button' as const) : ('submit' as const),
      form: formId,
      onClick: onRetry
    },
    login: onLogin && {
      label: 'Entrar de novo',
      type: 'button' as const,
      form: undefined,
      onClick: onLogin
    },
    restart: onRestart && {
      label: 'Recomeçar',
      type: 'button' as const,
      form: undefined,
      onClick: onRestart
    },
    setup: onSetup && {
      label: 'Corrigir credenciais',
      type: 'button' as const,
      form: undefined,
      onClick: onSetup
    },
    none: undefined
  }[error.action]

  return (
    <div className="error" role="alert">
      <p>{error.message}</p>
      {button && (
        <button type={button.type} form={button.form} disabled={busy} onClick={button.onClick}>
          {button.label}
        </button>
      )}
    </div>
  )
}
