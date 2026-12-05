import { useEffect, useRef, useState } from 'react'
import type { CourseTree, LessonView, NodeView } from '../../../shared/types'
import { ErrorBox } from '../ErrorBox'
import { describeError, errorCode, type ErrorInfo } from '../errors/messages'
import { lessonState, percentOf } from '../progress-view'
import { useRequest } from '../useRequest'

type Props = {
  courseId: string
  onBack: () => void
  onPlay: (lessonId: string) => void
}

type Actions = {
  play: (lessonId: string) => void
  toggle: (lessonId: string, completed: boolean) => void
}

// Fora do componente: as seções abertas continuam abertas na volta do player.
const openSections = new Set<string>()

const heading = (item: { number: string | null; title: string }): string =>
  item.number ? `${item.number} ${item.title}` : item.title

function Lessons(props: { lessons: LessonView[]; actions: Actions }): React.JSX.Element | null {
  const { lessons, actions } = props
  if (lessons.length === 0) return null
  return (
    <ul className="lessons">
      {lessons.map((lesson) => (
        <li key={lesson.id}>
          <button type="button" className="link" onClick={() => actions.play(lesson.id)}>
            {heading(lesson)}
          </button>
          <small>{lessonState(lesson)}</small>
          <input
            type="checkbox"
            aria-label={`Concluída: ${heading(lesson)}`}
            title="Concluída"
            checked={lesson.completed}
            onChange={(e) => actions.toggle(lesson.id, e.target.checked)}
          />
        </li>
      ))}
    </ul>
  )
}

function Node({ node, actions }: { node: NodeView; actions: Actions }): React.JSX.Element {
  const content = (
    <>
      <Lessons lessons={node.lessons} actions={actions} />
      {node.children.map((child) => (
        <Node key={child.id} node={child} actions={actions} />
      ))}
    </>
  )

  if (node.kind === 'module') {
    const done = node.total > 0 && node.completed === node.total
    return (
      <section className="module">
        <h2>
          <span>{heading(node)}</span>
          <small>
            {node.completed}/{node.total}
            {done && ' ✓'}
          </small>
        </h2>
        <progress
          aria-label={`Progresso de ${heading(node)}`}
          value={node.completed}
          max={node.total || 1}
        />
        {content}
      </section>
    )
  }

  return (
    <details
      className="section"
      open={openSections.has(node.id)}
      onToggle={(e) => {
        if (e.currentTarget.open) openSections.add(node.id)
        else openSections.delete(node.id)
      }}
    >
      <summary>{heading(node)}</summary>
      {content}
    </details>
  )
}

export function Course({ courseId, onBack, onPlay }: Props): React.JSX.Element {
  const [tree, setTree] = useState<CourseTree | null>(null)
  const [loadError, setLoadError] = useState<ErrorInfo | null>(null)
  const [attempt, setAttempt] = useState(0)
  const marking = useRequest()
  const lastMark = useRef<[string, boolean] | null>(null)

  // só o banco local: funciona sem conexão
  useEffect(() => {
    let current = true
    window.api.library.course(courseId).then(
      (loaded) => current && setTree(loaded),
      (failure) => current && setLoadError(describeError(errorCode(failure)))
    )
    return () => {
      current = false
    }
  }, [courseId, attempt])

  function toggle(lessonId: string, completed: boolean): void {
    lastMark.current = [lessonId, completed]
    void marking.run(async () => {
      await window.api.player.setCompleted(lessonId, completed)
      // as contagens vêm do banco
      setTree(await window.api.library.course(courseId))
    })
  }

  function reload(): void {
    setLoadError(null)
    setAttempt((n) => n + 1)
  }

  const actions: Actions = { play: onPlay, toggle }
  const all = tree ? countLessons(tree) : null

  return (
    <main className="wide">
      <nav>
        <button type="button" onClick={onBack}>
          Voltar à biblioteca
        </button>
      </nav>
      {loadError ? (
        <ErrorBox request={{ error: loadError, busy: false }} onRetry={reload} />
      ) : !tree || !all ? (
        <p>Carregando…</p>
      ) : (
        <>
          <h1>{tree.title}</h1>
          <progress aria-label="Progresso do curso" value={all.completed} max={all.total || 1} />
          <p>{percentOf(all.completed, all.total)}%</p>
          <div className="sticky">
            <ErrorBox
              request={marking}
              onRetry={() => lastMark.current && toggle(...lastMark.current)}
            />
          </div>
          {tree.modules.map((node) => (
            <Node key={node.id} node={node} actions={actions} />
          ))}
          {tree.unassigned.length > 0 && (
            <section className="module">
              <h2>Sem módulo</h2>
              <Lessons lessons={tree.unassigned} actions={actions} />
            </section>
          )}
        </>
      )}
    </main>
  )
}

// os módulos já somam as próprias subárvores
function countLessons(tree: CourseTree): { total: number; completed: number } {
  return tree.modules.reduce(
    (sum, node) => ({
      total: sum.total + node.total,
      completed: sum.completed + node.completed
    }),
    {
      total: tree.unassigned.length,
      completed: tree.unassigned.filter((lesson) => lesson.completed).length
    }
  )
}
