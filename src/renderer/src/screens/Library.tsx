import { useEffect, useState } from 'react'
import type { CourseCard } from '../../../shared/types'
import { ErrorBox } from '../ErrorBox'
import { describeError, errorCode, type ErrorInfo } from '../errors/messages'
import { percentOf } from '../progress-view'

type Props = {
  onImport: () => void
  onOpenCourse: (courseId: string) => void
  onPlay: (courseId: string, lessonId: string) => void
}

export function Library({ onImport, onOpenCourse, onPlay }: Props): React.JSX.Element {
  const [courses, setCourses] = useState<CourseCard[] | null>(null)
  const [error, setError] = useState<ErrorInfo | null>(null)
  const [attempt, setAttempt] = useState(0)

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

  return (
    <main className="wide">
      <h1>Biblioteca</h1>
      <button type="button" onClick={onImport}>
        Importar curso
      </button>
      {error ? (
        <ErrorBox request={{ error, busy: false }} onRetry={reload} />
      ) : !courses ? (
        <p>Carregando…</p>
      ) : courses.length === 0 ? (
        <p>Nenhum curso ainda.</p>
      ) : (
        <ul className="courses">
          {courses.map((course) => {
            const { resume } = course
            return (
              <li key={course.id}>
                <h2>
                  <button type="button" className="link" onClick={() => onOpenCourse(course.id)}>
                    {course.title}
                  </button>
                </h2>
                <progress
                  aria-label={`Progresso de ${course.title}`}
                  value={course.completed}
                  max={course.total || 1}
                />
                <p>
                  {course.completed}/{course.total} aulas ·{' '}
                  {percentOf(course.completed, course.total)}%
                </p>
                {resume && (
                  <div className="resume">
                    <button type="button" onClick={() => onPlay(course.id, resume.lessonId)}>
                      Continuar
                    </button>
                    <small>{resume.title}</small>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </main>
  )
}
