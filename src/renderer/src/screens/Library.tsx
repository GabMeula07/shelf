import { useEffect, useRef, useState } from 'react'
import type { CourseCard } from '../../../shared/types'
import { courseCover } from '../cover'
import { ErrorBox } from '../ErrorBox'
import { describeError, errorCode, type ErrorInfo } from '../errors/messages'
import { formatClock } from '../format'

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
  const track = useRef<HTMLDivElement>(null)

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
        <p role="status">Carregando…</p>
      ) : (
        <>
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
                      <svg width="36" height="36" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M8 5v14l11-7z" fill="var(--accent)" />
                      </svg>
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
                  <span aria-hidden="true">‹</span>
                </button>
                <button type="button" aria-label="Próximos cursos" onClick={() => scroll(1)}>
                  <span aria-hidden="true">›</span>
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
                return (
                  <button
                    key={course.id}
                    type="button"
                    data-slide
                    className="cc gb glass course-card"
                    onClick={() => onOpenCourse(course.id)}
                  >
                    <div
                      className="cover"
                      aria-hidden="true"
                      style={{ background: cover.gradient }}
                    >
                      {cover.initials}
                    </div>
                    <div className="course-info">
                      <span className="course-title">{course.title}</span>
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
                  </button>
                )
              })}
              <button
                type="button"
                className="cc add-card"
                aria-label="Importar novo curso"
                onClick={onImport}
              >
                <span aria-hidden="true" className="add-plus">
                  +
                </span>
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
