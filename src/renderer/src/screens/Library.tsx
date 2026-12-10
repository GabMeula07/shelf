import { ChevronLeft, ChevronRight, Pencil, Play, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { MAX_TITLE_LENGTH, normalizeTitle } from '../../../shared/titles'
import type { CourseCard } from '../../../shared/types'
import { courseCover } from '../cover'
import { ErrorBox } from '../ErrorBox'
import { describeError, errorCode, type ErrorInfo } from '../errors/messages'
import { formatClock } from '../format'
import { restoreFocusAfterKey } from '../lib/focus'
import { createSerial } from '../organize/serial'
import { useRequest } from '../useRequest'
import { ShelfLoader } from '../components/ShelfLoader'

type Props = {
  onImport: () => void
  onOpenCourse: (courseId: string) => void
  onPlay: (courseId: string, lessonId: string) => void
}

const CARD_GAP = 16

export function Library({ onImport, onOpenCourse, onPlay }: Props): React.JSX.Element {
  const [courses, setCourses] = useState<CourseCard[] | null>(null)
  const [error, setError] = useState<ErrorInfo | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const track = useRef<HTMLDivElement>(null)
  // Enter e o blur que vem logo depois não podem confirmar duas vezes
  const settled = useRef(false)
  const renameButtons = useRef(new Map<string, HTMLButtonElement | null>())
  const renameRequest = useRequest()
  const serial = useRef(createSerial())
  const lastRename = useRef<[string, string] | null>(null)

  // só o banco local: funciona sem conexão
  useEffect(() => {
    let current = true
    window.api.library.list().then(
      (list) => current && setCourses(list),
      (failure) => current && setError(describeError(errorCode(failure)))
    )
    return () => {
      current = false
    }
  }, [attempt])

  function reload(): void {
    setError(null)
    setAttempt((n) => n + 1)
  }

  function renameCourse(courseId: string, title: string): void {
    void serial.current(async () => {
      lastRename.current = [courseId, title]
      await renameRequest.run(async () => {
        await window.api.organize.renameCourse(courseId, title)
        setCourses(await window.api.library.list())
      })
    })
  }

  function startRename(course: CourseCard): void {
    settled.current = false
    setEditingId(course.id)
    setDraft(course.title)
  }

  function finishRename(course: CourseCard, commit: boolean, key?: 'Enter' | 'Escape'): void {
    if (settled.current || editingId !== course.id) return
    settled.current = true
    const clean = normalizeTitle(draft)
    setEditingId(null)
    // vazio ou igual ao atual: nada a gravar, o título anterior continua
    if (commit && clean !== null && clean !== course.title) renameCourse(course.id, clean)
    if (key) restoreFocusAfterKey(key, () => renameButtons.current.get(course.id) ?? null)
  }

  function scroll(direction: -1 | 1): void {
    const element = track.current
    if (!element) return
    const slide = element.querySelector<HTMLElement>('[data-slide]')
    element.scrollBy({ left: direction * ((slide?.offsetWidth ?? 264) + CARD_GAP) })
  }

  // um "Continuar" por curso com progresso: o app não sabe qual foi assistido por último
  const resuming = courses?.filter((course) => course.resume) ?? []

  return (
    <div className="library">
      <header className="lib-head">
        <h1>Biblioteca</h1>
        <button type="button" className="btn-primary" onClick={onImport}>
          Importar curso
        </button>
      </header>

      {error ? (
        <ErrorBox request={{ error, busy: false }} onRetry={reload} />
      ) : !courses ? (
        <ShelfLoader size="sm" />
      ) : (
        <>
          {renameRequest.error && (
            <div className="sticky">
              <ErrorBox
                request={renameRequest}
                onRetry={() => lastRename.current && renameCourse(...lastRename.current)}
              />
            </div>
          )}
          {resuming.length > 0 && (
            <section aria-label="Continue de onde parou" className="lib-resume">
              {resuming.map((course) => {
                const { resume } = course
                if (!resume) return null
                return (
                  <article key={course.id} className="gb glass hero">
                    <button
                      type="button"
                      className="hero-thumb"
                      aria-label={`Continuar aula ${resume.title}`}
                      onClick={() => onPlay(course.id, resume.lessonId)}
                    >
                      <Play size={36} color="var(--accent)" fill="var(--accent)" />
                    </button>
                    <div className="hero-body">
                      <div className="dim">Continue de onde parou</div>
                      <div className="hero-title">{resume.title}</div>
                      <div className="dim">{course.title}</div>
                      <div className="hero-actions">
                        <button
                          type="button"
                          className="btn-primary"
                          onClick={() => onPlay(course.id, resume.lessonId)}
                        >
                          Continuar
                        </button>
                        <span className="mono dim">{formatClock(resume.resumeAtSec)}</span>
                      </div>
                    </div>
                  </article>
                )
              })}
            </section>
          )}

          <section aria-label="Seus cursos" className="lib-courses">
            <div className="lib-courses-head">
              <h2>Seus cursos</h2>
              <div className="lib-arrows">
                <button type="button" aria-label="Cursos anteriores" onClick={() => scroll(-1)}>
                  <ChevronLeft size={20} />
                </button>
                <button type="button" aria-label="Próximos cursos" onClick={() => scroll(1)}>
                  <ChevronRight size={20} />
                </button>
              </div>
            </div>
            {courses.length === 0 && <p className="dim">Nenhum curso ainda.</p>}
            <div
              className="track lib-track"
              ref={track}
              tabIndex={0}
              role="region"
              aria-label="Carrossel de cursos, use as setas do teclado para rolar"
            >
              {courses.map((course) => {
                const cover = courseCover(course.id, course.title)
                const percent = course.total > 0 ? course.percent : 0
                const editing = editingId === course.id
                return (
                  <article
                    key={course.id}
                    data-slide
                    data-editing={editing || undefined}
                    className="cc gb glass course-card"
                  >
                    <div
                      className="cover"
                      aria-hidden="true"
                      style={course.coverUrl ? undefined : { background: cover.gradient }}
                    >
                      {course.coverUrl ? (
                        <img className="cover-img" src={course.coverUrl} alt="" />
                      ) : (
                        cover.initials
                      )}
                    </div>
                    <div className="course-info">
                      <div className="course-title-row">
                        {editing ? (
                          <input
                            className="course-title-input"
                            aria-label={`Novo título do curso ${course.title}`}
                            value={draft}
                            maxLength={MAX_TITLE_LENGTH}
                            autoFocus
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => setDraft(e.target.value)}
                            onBlur={() => finishRename(course, true)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                finishRename(course, true, 'Enter')
                              } else if (e.key === 'Escape') {
                                e.preventDefault()
                                finishRename(course, false, 'Escape')
                              }
                            }}
                          />
                        ) : (
                          <>
                            <button
                              type="button"
                              className="course-open"
                              onClick={() => onOpenCourse(course.id)}
                            >
                              <span className="course-title">{course.title}</span>
                            </button>
                            <button
                              ref={(el) => {
                                if (el) renameButtons.current.set(course.id, el)
                                else renameButtons.current.delete(course.id)
                              }}
                              type="button"
                              className="course-rename-btn"
                              aria-label={`Renomear curso ${course.title}`}
                              title="Renomear curso"
                              onClick={() => startRename(course)}
                            >
                              <Pencil size={15} aria-hidden />
                            </button>
                          </>
                        )}
                      </div>
                      <div
                        className="bar"
                        role="progressbar"
                        aria-label={`Progresso do curso ${course.title}`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={percent}
                      >
                        <div className="fill" style={{ width: `${percent}%` }} />
                      </div>
                      <div className="course-meta dim">
                        <span>
                          {course.total > 0
                            ? `${course.completedCount} de ${course.total} aulas`
                            : 'sem aulas'}
                        </span>
                        <span className="mono">{percent}%</span>
                      </div>
                    </div>
                  </article>
                )
              })}
              <button
                type="button"
                className="cc add-card"
                aria-label="Importar novo curso"
                onClick={onImport}
              >
                <Plus size={32} aria-hidden="true" />
                <span className="add-title">Importar curso</span>
                <span className="dim">Escolha um canal ou grupo</span>
              </button>
            </div>
          </section>
        </>
      )}
    </div>
  )
}
