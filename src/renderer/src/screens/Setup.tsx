import { useState, type FormEvent } from 'react'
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
    <main>
      <h1>Configuração</h1>
      <p>
        Para acessar o Telegram, o app precisa das suas credenciais de API: crie em{' '}
        <a href="https://my.telegram.org" target="_blank" rel="noreferrer">
          my.telegram.org › API development tools
        </a>
        .
      </p>
      <form id="setup" onSubmit={submit}>
        <label>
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
        <label>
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
        <button type="submit" disabled={request.busy}>
          {request.busy ? 'Salvando…' : 'Salvar'}
        </button>
      </form>
      <ErrorBox request={request} formId="setup" />
    </main>
  )
}
