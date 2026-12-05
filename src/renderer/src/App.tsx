import { useEffect, useState } from 'react'
import type { AuthStatus } from '../../shared/api'
import { describeError, errorCode, type ErrorInfo } from './errors/messages'
import { Library } from './screens/Library'
import { Login } from './screens/Login'
import { Setup } from './screens/Setup'

type Screen = AuthStatus | 'loading'

function App(): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>('loading')
  const [failure, setFailure] = useState<ErrorInfo | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    window.api.auth.status().then(
      (status) => current && setScreen(status),
      (error) => current && setFailure(describeError(errorCode(error)))
    )
    return () => {
      current = false
    }
  }, [attempt])

  switch (screen) {
    case 'loading':
      return (
        <main>
          {failure ? (
            <div className="error" role="alert">
              <p>{failure.message}</p>
              <button
                type="button"
                onClick={() => {
                  setFailure(null)
                  setAttempt((n) => n + 1)
                }}
              >
                Tentar de novo
              </button>
            </div>
          ) : (
            <p>Carregando…</p>
          )}
        </main>
      )
    case 'needs-credentials':
      return <Setup onDone={() => setScreen('needs-login')} />
    case 'needs-login':
      return (
        <Login onDone={() => setScreen('ready')} onSetup={() => setScreen('needs-credentials')} />
      )
    case 'ready':
      return <Library />
  }
}

export default App
