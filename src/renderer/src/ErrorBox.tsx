import type { Request } from './useRequest'

type Props = {
  request: Request
  /** Formulário que "tentar de novo" reenvia, com os valores atuais. */
  formId: string
  onRestart?: () => void
  onSetup?: () => void
}

export function ErrorBox({ request, formId, onRestart, onSetup }: Props): React.JSX.Element | null {
  const { error, busy } = request
  if (!error) return null
  const button = {
    retry: { label: 'Tentar de novo', type: 'submit' as const, form: formId, onClick: undefined },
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
