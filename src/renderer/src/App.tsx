import { useEffect, useState } from 'react'
import type { AuthStatus } from '../../shared/api'
import { describeError, errorCode, type ErrorInfo } from './errors/messages'
import { Shell } from './components/Shell'
import { ChatPicker } from './screens/ChatPicker'
import { Course } from './screens/Course'
import { Library } from './screens/Library'
import { Login } from './screens/Login'
import { Materials } from './screens/Materials'
import { Player } from './screens/Player'
import { Settings } from './screens/Settings'
import { Setup } from './screens/Setup'
import { ShelfLoader } from './components/ShelfLoader'

type Screen = AuthStatus | 'loading'

/** Onde se está depois de entrar. */
type View =
  | { name: 'library' }
  | { name: 'import' }
  | { name: 'settings' }
  | { name: 'course'; courseId: string }
  | { name: 'materials'; courseId: string }
  | { name: 'player'; courseId: string; lessonId: string }

function App(): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>('loading')
  const [failure, setFailure] = useState<ErrorInfo | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [view, setView] = useState<View>({ name: 'library' })

  // Perguntar o status de novo é o que apaga a sessão recusada; os cursos ficam.
  function sessionExpired(): void {
    setView({ name: 'library' })
    setScreen('loading')
    setAttempt((n) => n + 1)
  }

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
        <main className="boot">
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
            <ShelfLoader />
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
      return ready()
  }

  function ready(): React.JSX.Element {
    const toLibrary = (): void => setView({ name: 'library' })
    const toCourse = (courseId: string): void => setView({ name: 'course', courseId })
    const toPlayer = (courseId: string, lessonId: string): void =>
      setView({ name: 'player', courseId, lessonId })

    function content(): React.JSX.Element {
      switch (view.name) {
        case 'library':
          return (
            <Library
              onImport={() => setView({ name: 'import' })}
              onOpenCourse={toCourse}
              onPlay={toPlayer}
            />
          )
        case 'import':
          return (
            <ChatPicker
              onBack={toLibrary}
              onImported={toCourse}
              onSessionExpired={sessionExpired}
            />
          )
        case 'settings':
          return (
            <Settings
              onBack={toLibrary}
              onOpenCourse={toCourse}
              onSignedOut={() => {
                // a próxima conversa com o main diz que falta entrar de novo
                setView({ name: 'library' })
                setScreen('needs-login')
              }}
            />
          )
        case 'course':
          return (
            <Course
              key={view.courseId}
              courseId={view.courseId}
              onBack={toLibrary}
              onPlay={(lessonId) => toPlayer(view.courseId, lessonId)}
              onMaterials={() => setView({ name: 'materials', courseId: view.courseId })}
            />
          )
        case 'materials':
          return <Materials courseId={view.courseId} onBack={() => toCourse(view.courseId)} />
        case 'player':
          return (
            <Player
              lessonId={view.lessonId}
              onBack={() => toCourse(view.courseId)}
              onOpenLesson={(lessonId) => toPlayer(view.courseId, lessonId)}
            />
          )
      }
    }
    return (
      <Shell
        active={view.name === 'import' || view.name === 'settings' ? view.name : 'library'}
        onLibrary={toLibrary}
        onImport={() => setView({ name: 'import' })}
        onSettings={() => setView({ name: 'settings' })}
      >
        {content()}
      </Shell>
    )
  }
}

export default App
