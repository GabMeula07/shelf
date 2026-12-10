import { ArrowLeft, Check, ChevronRight, Circle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { CourseTree, LessonView, NodeView, OfflineModule } from '../../../shared/types'
import { ErrorBox } from '../ErrorBox'
import { describeError, errorCode, type ErrorInfo } from '../errors/messages'
import { heading, nextLesson } from '../course-view'
import { formatClock, formatBytes, offlinePercent } from '../format'
import { lessonLabel } from '../progress-view'
import { InlineTitle } from '../organize/InlineTitle'
import { OrganizeTree } from '../organize/OrganizeTree'
import { createSerial } from '../organize/serial'
import { useOffline } from '../useOffline'
import { useRequest } from '../useRequest'
import { ShelfLoader } from '../components/ShelfLoader'

type Props = {
  courseId: string
  onBack: () => void
  onPlay: (lessonId: string) => void
  onMaterials: () => void
}

type Actions = {
  play: (lessonId: string) => void
  toggle: (lessonId: string, completed: boolean) => void
  offline: Map<string, OfflineModule>
  makeOffline: (nodeId: string) => void
  releaseOffline: (nodeId: string) => void
}

function OfflineRow({ node, actions }: { node: NodeView; actions: Actions }): React.JSX.Element {
  const current = actions.offline.get(node.id)
  const name = heading(node)
  if (!current) {
    return (
      <div className="offline-row">
        <button type="button" className="btn-ghost" onClick={() => actions.makeOffline(node.id)}>
          Disponibilizar offline
        </button>
        <span className="faint">Baixa as aulas inteiras; ficam fora do limite do cache.</span>
      </div>
    )
  }
  const percent = offlinePercent(current.cachedBytes, current.totalBytes)
  return (
    <div className="offline-row">
      <span className="dim" role="status">
        {current.state === 'done'
          ? `Disponível offline · ${formatBytes(current.cachedBytes)}`
          : current.state === 'downloading'
            ? `Baixando… ${percent}%`
            : `Download parado em ${percent}%`}
      </span>
      {current.state === 'paused' && (
        <button type="button" className="btn-ghost" onClick={() => actions.makeOffline(node.id)}>
          Continuar
        </button>
      )}
      <button
        type="button"
        className="btn-ghost"
        aria-label={`Liberar espaço do módulo ${name}`}
        onClick={() => actions.releaseOffline(node.id)}
      >
        Liberar espaço
      </button>
    </div>
  )
}

// Fora do componente: o que está aberto ou fechado continua assim na volta do player.
const openSections = new Set<string>()
const closedModules = new Set<string>()

function Lessons(props: { lessons: LessonView[]; actions: Actions }): React.JSX.Element | null {
  const { lessons, actions } = props
  if (lessons.length === 0) return null
  return (
    <ul className="lessons">
      {lessons.map((lesson) => {
        const done = lesson.status === 'completed'
        return (
          <li key={lesson.id} className={done ? 'lesson done' : 'lesson'}>
            <button
              type="button"
              className="lesson-mark"
              aria-pressed={done}
              aria-label={`Concluída: ${heading(lesson)}`}
              title="Concluída"
              onClick={() => actions.toggle(lesson.id, !done)}
            >
              {done ? <Check size={18} /> : <Circle size={18} />}
            </button>
            <button type="button" className="lesson-play" onClick={() => actions.play(lesson.id)}>
              {lesson.code && <span className="mono faint">{lesson.code}</span>}
              <span className="lesson-title">{heading(lesson)}</span>
              <span className="dim">{lessonLabel(lesson)}</span>
              <span className="mono faint">{formatClock(lesson.durationSec)}</span>
            </button>
          </li>
        )
      })}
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
    const done = node.total > 0 && node.completedCount === node.total
    const percent = node.total > 0 ? Math.round((node.completedCount / node.total) * 100) : 0
    return (
      <details
        className="module gb"
        open={!closedModules.has(node.id)}
        onToggle={(e) => {
          if (e.currentTarget.open) closedModules.delete(node.id)
          else closedModules.add(node.id)
        }}
      >
        <summary>
          <h2>
            <ChevronRight className="chev" size={16} />
            {heading(node)}
          </h2>
          <span className="module-progress dim">
            <span
              className="bar bar-thin"
              role="progressbar"
              aria-label={`Progresso de ${heading(node)}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
            >
              <span className="fill" style={{ width: `${percent}%` }} />
            </span>
            <span className={done ? 'accent' : undefined}>
              {node.completedCount}/{node.total}
              {done && <Check size={14} />}
            </span>
          </span>
        </summary>
        <OfflineRow node={node} actions={actions} />
        {content}
      </details>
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
      <summary className="dim">
        <ChevronRight className="chev" size={16} />
        {heading(node)}
      </summary>
      {content}
    </details>
  )
}

export function Course({ courseId, onBack, onPlay, onMaterials }: Props): React.JSX.Element {
  const [tree, setTree] = useState<CourseTree | null>(null)
  const [loadError, setLoadError] = useState<ErrorInfo | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [organizing, setOrganizing] = useState(false)
  const marking = useRequest()
  const renaming = useRequest()
  const offlineRequest = useRequest()
  const { modules: offlineModules, refresh: refreshOffline } = useOffline()
  const lastMark = useRef<[string, boolean] | null>(null)
  const renameSerial = useRef(createSerial())
  const lastRename = useRef<string | null>(null)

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

  function renameCourse(title: string): void {
    void renameSerial.current(async () => {
      lastRename.current = title
      await renaming.run(async () => {
        await window.api.organize.renameCourse(courseId, title)
        setTree(await window.api.library.course(courseId))
      })
    })
  }

  function reload(): void {
    setLoadError(null)
    setAttempt((n) => n + 1)
  }

  const actions: Actions = {
    play: onPlay,
    toggle,
    offline: new Map(offlineModules.map((m) => [m.nodeId, m])),
    makeOffline: (nodeId) =>
      void offlineRequest.run(async () => {
        await window.api.offline.make(nodeId)
        await refreshOffline()
      }),
    releaseOffline: (nodeId) =>
      void offlineRequest.run(async () => {
        await window.api.offline.release(nodeId)
        await refreshOffline()
      })
  }
  const next = tree ? nextLesson(tree) : null

  return (
    <div className="course">
      <button type="button" className="crumb" onClick={onBack}>
        <ArrowLeft size={16} /> Biblioteca
      </button>
      {loadError ? (
        <ErrorBox request={{ error: loadError, busy: false }} onRetry={reload} />
      ) : !tree ? (
        <ShelfLoader size="sm" />
      ) : (
        <>
          <div className="course-head">
            {organizing ? (
              <h1 className="course-head-title">
                <InlineTitle
                  value={tree.title}
                  label={`curso ${tree.title}`}
                  onCommit={renameCourse}
                />
              </h1>
            ) : (
              <h1>{tree.title}</h1>
            )}
            <div className="course-actions">
              <button type="button" className="btn-ghost" onClick={onMaterials}>
                Materiais
              </button>
              <button
                type="button"
                className="btn-ghost"
                aria-pressed={organizing}
                onClick={() => setOrganizing((on) => !on)}
              >
                {organizing ? 'Concluir' : 'Organizar'}
              </button>
              {next && !organizing && (
                <button type="button" className="btn-primary" onClick={() => onPlay(next.id)}>
                  {next.code ? `Continuar ${next.code}` : 'Continuar'}
                </button>
              )}
            </div>
          </div>
          <div className="course-progress dim">
            <div
              className="bar bar-thin"
              role="progressbar"
              aria-label="Progresso do curso"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={tree.total > 0 ? tree.percent : 0}
            >
              <div className="fill" style={{ width: `${tree.total > 0 ? tree.percent : 0}%` }} />
            </div>
            <span>
              {tree.total > 0 ? tree.percent : 0}% · {tree.completedCount} de {tree.total} aulas
            </span>
          </div>
          <div className="sticky">
            <ErrorBox
              request={marking}
              onRetry={() => lastMark.current && toggle(...lastMark.current)}
            />
            <ErrorBox
              request={renaming}
              onRetry={() => lastRename.current && renameCourse(lastRename.current)}
            />
            <ErrorBox request={offlineRequest} />
          </div>
          {organizing ? (
            <OrganizeTree
              tree={tree}
              onChange={async () => setTree(await window.api.library.course(courseId))}
            />
          ) : (
            <>
              {tree.modules.map((node) => (
                <Node key={node.id} node={node} actions={actions} />
              ))}
              {tree.unassigned.length > 0 && (
                <section className="module unassigned">
                  <h2>Sem módulo</h2>
                  <Lessons lessons={tree.unassigned} actions={actions} />
                </section>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}
