import { useState, type FormEvent } from 'react'
import { AuthLayout } from '../components/AuthLayout'
import { ErrorBox } from '../ErrorBox'
import { useRefocus, useRequest } from '../useRequest'

export function Setup({ onDone }: { onDone: () => void }): React.JSX.Element {
  const [apiId, setApiId] = useState('')
  const [apiHash, setApiHash] = useState('')
  const request = useRequest()
  const input = useRefocus(request)

  function submit(event: FormEvent): void {
    event.preventDefault()
    void request.run(async () => {
      await window.api.auth.setCredentials(Number(apiId), apiHash)
      onDone()
    })
  }

  return (
    <AuthLayout
      step={1}
      heading="Conecte sua API do Telegram"
      help={
        <>
          Crie as chaves em{' '}
          <a href="https://my.telegram.org" target="_blank" rel="noreferrer" className="accent">
            my.telegram.org
          </a>
          , em “API development tools”.
        </>
      }
    >
      <form id="setup" onSubmit={submit}>
        <label className="field">
          api_id
          <input
            ref={input}
            type="number"
            min="1"
            step="1"
            required
            autoFocus
            disabled={request.busy}
            value={apiId}
            onChange={(e) => setApiId(e.target.value)}
          />
        </label>
        <label className="field">
          api_hash
          <input
            type="password"
            required
            autoComplete="off"
            disabled={request.busy}
            value={apiHash}
            onChange={(e) => setApiHash(e.target.value)}
          />
        </label>
        <button type="submit" className="btn-primary" disabled={request.busy}>
          {request.busy ? 'Salvando…' : 'Salvar e continuar'}
        </button>
      </form>
      <ErrorBox request={request} formId="setup" />
    </AuthLayout>
  )
}
