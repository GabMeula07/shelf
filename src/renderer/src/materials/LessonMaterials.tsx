import { useEffect, useState } from 'react'
import type { LessonMaterialGroup } from '../../../shared/types'
import { describeError, errorCode } from '../errors/messages'

const GROUP_TITLES: Record<LessonMaterialGroup['scope'], string> = {
  lesson: 'Desta aula',
  section: 'Desta seção',
  module: 'Deste módulo',
  course: 'Do curso'
}

/** "Materiais" da aula: o que está ligado a ela, à seção, ao módulo e ao curso. Sem nada, some. */
export function LessonMaterials({ lessonId }: { lessonId: string }): React.JSX.Element | null {
  const [groups, setGroups] = useState<LessonMaterialGroup[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    window.api.materials.forLesson(lessonId).then(
      (loaded) => current && setGroups(loaded),
      () => current && setGroups([])
    )
    return () => {
      current = false
    }
  }, [lessonId])

  if (groups.length === 0) return null

  function open(run: () => Promise<void>): void {
    setError(null)
    run().catch((failure) => setError(describeError(errorCode(failure)).message))
  }

  return (
    <aside className="gb glass section-panel lesson-materials" aria-label="Materiais">
      <h2>Materiais</h2>
      {groups.map((group) => (
        <section key={group.scope} aria-label={GROUP_TITLES[group.scope]}>
          <h3>{GROUP_TITLES[group.scope]}</h3>
          <ul>
            {group.files.map((file) => (
              <li key={file.id}>
                <span>{file.name}</span>
                <button
                  type="button"
                  className="btn-ghost"
                  // sem tomar o foco: o espaço continua pausando o vídeo
                  onMouseDown={(event) => event.preventDefault()}
                  aria-label={`Abrir ${file.name}`}
                  onClick={() => open(() => window.api.materials.open(file.id))}
                >
                  Abrir
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  onMouseDown={(event) => event.preventDefault()}
                  aria-label={`Abrir a pasta de ${file.name}`}
                  onClick={() => open(() => window.api.materials.openFolder(file.id))}
                >
                  Abrir pasta
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {error && (
        <p className="danger-text" role="alert">
          {error}
        </p>
      )}
    </aside>
  )
}
