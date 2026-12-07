import { ArrowLeft } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { CourseMaterials, CourseTree, MaterialPackageView } from '../../../shared/types'
import { ErrorBox } from '../ErrorBox'
import { describeError, errorCode, type ErrorInfo } from '../errors/messages'
import { formatBytes } from '../format'
import { linkOptions } from '../materials/link-targets'
import { useRequest } from '../useRequest'
import { ShelfLoader } from '../components/ShelfLoader'

type Props = { courseId: string; onBack: () => void }

const POLL_MS = 1500

function PackageCard(props: {
  pkg: MaterialPackageView
  onDownload: (packageId: string) => void
}): React.JSX.Element {
  const { pkg, onDownload } = props
  const action = pkg.kind === 'zip' ? 'Baixar e extrair' : 'Baixar'
  const parts = pkg.parts > 1 ? `Dividido em ${pkg.parts} partes · são juntadas e extraídas` : null
  const message = {
    pending: '',
    downloading: 'Baixando as partes. Você pode continuar assistindo.',
    ready:
      pkg.kind === 'zip'
        ? 'Pacote baixado e extraído.'
        : pkg.kind === 'archive'
          ? 'Baixado. Extraia por fora com a sua ferramenta.'
          : 'Arquivo baixado.',
    failed: 'O download não terminou. Nada foi extraído; confira a conexão.'
  }[pkg.state]
  return (
    <section className="card gb settings-card pkg" aria-label={pkg.name}>
      <div className="pkg-info">
        <span className="mono">{pkg.name}</span>
        <span className="dim">
          {[formatBytes(pkg.sizeBytes), parts].filter(Boolean).join(' · ')}
        </span>
      </div>
      {pkg.state !== 'ready' && (
        <button
          type="button"
          className="btn-primary"
          disabled={pkg.state === 'downloading'}
          onClick={() => onDownload(pkg.id)}
        >
          {pkg.state === 'downloading'
            ? 'Baixando…'
            : pkg.state === 'failed'
              ? 'Tentar de novo'
              : action}
        </button>
      )}
      <p role="status" className={pkg.state === 'failed' ? 'danger-text' : 'dim'}>
        {message}
      </p>
    </section>
  )
}

export function Materials({ courseId, onBack }: Props): React.JSX.Element {
  const [data, setData] = useState<CourseMaterials | null>(null)
  const [tree, setTree] = useState<CourseTree | null>(null)
  const [loadError, setLoadError] = useState<ErrorInfo | null>(null)
  const [attempt, setAttempt] = useState(0)
  const request = useRequest()

  useEffect(() => {
    let current = true
    Promise.all([window.api.materials.list(courseId), window.api.library.course(courseId)]).then(
      ([loaded, loadedTree]) => {
        if (!current) return
        setData(loaded)
        setTree(loadedTree)
      },
      (failure) => current && setLoadError(describeError(errorCode(failure)))
    )
    return () => {
      current = false
    }
  }, [courseId, attempt])

  const refresh = useCallback(async (): Promise<void> => {
    try {
      setData(await window.api.materials.list(courseId))
    } catch {
      // a lista fica como estava; o próximo ciclo tenta de novo
    }
  }, [courseId])

  const downloading = data?.packages.some((pkg) => pkg.state === 'downloading') ?? false
  useEffect(() => {
    if (!downloading) return
    const timer = setInterval(() => void refresh(), POLL_MS)
    return () => clearInterval(timer)
  }, [downloading, refresh])

  const options = tree ? linkOptions(tree) : []
  const withFolder = (fileId: string): void => {
    void request.run(() => window.api.materials.openFolder(fileId))
  }

  return (
    <div className="course materials">
      <button type="button" className="crumb" onClick={onBack}>
        <ArrowLeft size={16} /> Curso
      </button>
      <h1>Materiais</h1>
      <p className="dim">Nada é baixado sem você pedir.</p>
      {loadError ? (
        <ErrorBox
          request={{ error: loadError, busy: false }}
          onRetry={() => {
            setLoadError(null)
            setAttempt((n) => n + 1)
          }}
        />
      ) : !data ? (
        <ShelfLoader size="sm" />
      ) : data.packages.length === 0 ? (
        <p className="dim">Este curso não tem materiais.</p>
      ) : (
        <>
          {data.packages.map((pkg) => (
            <PackageCard
              key={pkg.id}
              pkg={pkg}
              onDownload={(packageId) =>
                void request.run(async () => {
                  await window.api.materials.download(courseId, packageId)
                  await refresh()
                })
              }
            />
          ))}
          <h2 className="materials-extracted">Já extraídos</h2>
          {data.files.length === 0 ? (
            <p className="dim">Nenhum arquivo ainda. Baixe um pacote acima.</p>
          ) : (
            <ul className="card gb settings-card file-list">
              {data.files.map((file) => (
                <li key={file.id}>
                  <span className="file-name">{file.relPath}</span>
                  <label className="file-link">
                    <span className="dim">Ligado a</span>
                    <select
                      aria-label={`Ligar ${file.name} a…`}
                      value={`${file.link.kind}:${file.link.id}`}
                      onChange={(event) => {
                        const option = options.find((o) => o.key === event.target.value)
                        if (!option) return
                        void request.run(async () => {
                          await window.api.materials.link(file.id, option.kind, option.id)
                          await refresh()
                        })
                      }}
                    >
                      {options.map((option) => (
                        <option key={option.key} value={option.key}>
                          {'  '.repeat(option.depth)}
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="btn-ghost"
                    aria-label={`Abrir ${file.name}`}
                    onClick={() => void request.run(() => window.api.materials.open(file.id))}
                  >
                    Abrir
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    aria-label={`Abrir a pasta de ${file.name}`}
                    onClick={() => withFolder(file.id)}
                  >
                    Abrir pasta
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <ErrorBox request={request} />
    </div>
  )
}
