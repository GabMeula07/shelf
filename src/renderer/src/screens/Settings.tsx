import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { CacheUsage } from '../../../shared/types'
import { ErrorBox } from '../ErrorBox'
import { formatBytes, limitFromGb, offlinePercent } from '../format'
import { useOffline } from '../useOffline'
import { useRequest } from '../useRequest'

type Props = {
  onBack: () => void
  /** Depois de sair: volta para o login. */
  onSignedOut: () => void
  onOpenCourse: (courseId: string) => void
}

const GIB = 1024 ** 3
const gbText = (bytes: number): string => String(Math.round((bytes / GIB) * 10) / 10)

export function Settings({ onBack, onSignedOut, onOpenCourse }: Props): React.JSX.Element {
  const [usage, setUsage] = useState<CacheUsage | null>(null)
  const [draft, setDraft] = useState('')
  const [invalid, setInvalid] = useState(false)
  const saving = useRequest()
  const leaving = useRequest()
  const releasing = useRequest()
  const { modules, refresh } = useOffline()

  useEffect(() => {
    let current = true
    window.api.cache.usage().then(
      (loaded) => {
        if (!current) return
        setUsage(loaded)
        setDraft(gbText(loaded.limitBytes))
      },
      () => undefined
    )
    return () => {
      current = false
    }
  }, [])

  function commit(): void {
    const bytes = limitFromGb(draft)
    setInvalid(bytes === null)
    if (bytes === null || bytes === usage?.limitBytes) return
    void saving.run(async () => {
      await window.api.cache.setLimit(bytes)
      setUsage(await window.api.cache.usage())
    })
  }

  const percent = usage ? Math.min(100, Math.round((usage.usedBytes / usage.limitBytes) * 100)) : 0
  const overLimit = usage !== null && usage.usedBytes > usage.limitBytes

  return (
    <div className="course settings">
      <button type="button" className="crumb" onClick={onBack}>
        <ArrowLeft size={16} /> Biblioteca
      </button>
      <h1>Configurações</h1>

      <section className="card gb settings-card" aria-labelledby="cache-title">
        <h2 id="cache-title">Cache de vídeo</h2>
        <div
          className="bar"
          role="progressbar"
          aria-label="Cache usado"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        >
          <div className="fill" style={{ width: `${percent}%` }} />
        </div>
        <p className="dim">
          {usage
            ? `${formatBytes(usage.usedBytes)} de ${formatBytes(usage.limitBytes)} usados`
            : '…'}{' '}
          · só os trechos assistidos
        </p>
        <label className="field settings-limit">
          Limite (GB)
          <input
            type="number"
            min="1"
            step="0.5"
            inputMode="decimal"
            value={draft}
            disabled={!usage}
            aria-invalid={invalid}
            aria-describedby="cache-note"
            onChange={(e) => {
              setDraft(e.target.value)
              setInvalid(false)
            }}
            onBlur={commit}
            onKeyDown={(e) => e.key === 'Enter' && commit()}
          />
        </label>
        <p id="cache-note" role="status" className={invalid ? 'danger-text' : 'amber-text'}>
          {invalid
            ? 'Use um limite de pelo menos 1 GB. O limite anterior continua valendo.'
            : overLimit
              ? 'Os trechos assistidos há mais tempo serão removidos.'
              : ''}
        </p>
        <ErrorBox request={saving} onRetry={commit} />
      </section>

      <section className="card gb settings-card" aria-labelledby="offline-title">
        <h2 id="offline-title">
          Disponíveis offline <span className="faint">(não contam no limite)</span>
        </h2>
        {modules.length === 0 && (
          <p className="dim">
            Nenhum módulo ainda. Em um curso, abra um módulo e escolha “Disponibilizar offline”.
          </p>
        )}
        <ul className="offline-list">
          {modules.map((m) => {
            const name = `${m.number ? `${m.number} · ` : ''}${m.title}`
            return (
              <li key={m.nodeId}>
                <button type="button" className="link-btn" onClick={() => onOpenCourse(m.courseId)}>
                  <span>{name}</span>
                  <span className="faint">{m.courseTitle}</span>
                </button>
                <span className="dim" role="status">
                  {m.state === 'done'
                    ? formatBytes(m.cachedBytes)
                    : m.state === 'downloading'
                      ? `Baixando… ${offlinePercent(m.cachedBytes, m.totalBytes)}%`
                      : `Parado em ${offlinePercent(m.cachedBytes, m.totalBytes)}%`}
                </span>
                {m.state === 'paused' && (
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() =>
                      void releasing.run(async () => {
                        await window.api.offline.make(m.nodeId)
                        await refresh()
                      })
                    }
                  >
                    Continuar
                  </button>
                )}
                <button
                  type="button"
                  className="btn-ghost"
                  aria-label={`Liberar espaço do módulo ${name}`}
                  onClick={() =>
                    void releasing.run(async () => {
                      await window.api.offline.release(m.nodeId)
                      await refresh()
                    })
                  }
                >
                  Liberar espaço
                </button>
              </li>
            )
          })}
        </ul>
        <ErrorBox request={releasing} />
      </section>

      <section className="card gb settings-card settings-account" aria-labelledby="account-title">
        <div>
          <h2 id="account-title">Conta do Telegram</h2>
          <p className="dim">Conectada · sair não apaga biblioteca nem progresso</p>
        </div>
        <button
          type="button"
          className="btn-ghost"
          disabled={leaving.busy}
          onClick={() =>
            void leaving.run(async () => {
              await window.api.auth.signOut()
              onSignedOut()
            })
          }
        >
          {leaving.busy ? 'Saindo…' : 'Sair da conta'}
        </button>
      </section>
      <ErrorBox request={leaving} />
    </div>
  )
}
