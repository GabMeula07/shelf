import { ArrowLeft, Check, Circle, Play } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { AppApi } from '../../../shared/api'
import type { CourseTree } from '../../../shared/types'
import { heading, sectionOf } from '../course-view'
import { LessonMaterials } from '../materials/LessonMaterials'
import { lessonLabel } from '../progress-view'
import { ErrorBox } from '../ErrorBox'
import { describeError, errorCode, type ErrorInfo } from '../errors/messages'
import { keyToAction } from '../lib/keys'
import { ProgressSaver } from '../lib/progress-saver'
import { useRequest } from '../useRequest'
import { ShelfLoader } from '../components/ShelfLoader'

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]
const SKIP_SEC = 10
const COUNTDOWN_SEC = 5

type Props = {
  lessonId: string
  onBack: () => void
  onOpenLesson: (lessonId: string) => void
}

type Playback = Awaited<ReturnType<AppApi['player']['open']>>

type Failure = 'network' | 'load' | 'unsupported'

const FAILURES: Record<Failure, string> = {
  network: 'Falha de rede ao carregar o vídeo. Verifique sua conexão.',
  load: 'Não foi possível carregar o vídeo. Verifique sua conexão.',
  unsupported: 'Este vídeo não pode ser reproduzido aqui'
}

// Uma resposta de erro do servidor de mídia (sem internet, por exemplo) chega como
// "formato não suportado"; só a mensagem do Chromium diz se o problema é o arquivo.
function failureOf({ code, message }: MediaError): Failure | null {
  if (code === MediaError.MEDIA_ERR_ABORTED) return null
  if (code === MediaError.MEDIA_ERR_NETWORK) return 'network'
  if (code === MediaError.MEDIA_ERR_DECODE) return 'unsupported'
  return /DEMUXER|DECODER|PIPELINE/.test(message) ? 'unsupported' : 'load'
}

const durationOf = (video: HTMLVideoElement): number =>
  Number.isFinite(video.duration) ? video.duration : 0

/** A moldura sobrevive à troca de aula: a tela cheia continua na próxima. */
export function Player({ lessonId, onBack, onOpenLesson }: Props): React.JSX.Element {
  const stage = useRef<HTMLDivElement>(null)
  return (
    <div ref={stage} className="player">
      <button type="button" className="crumb" onClick={onBack}>
        <ArrowLeft size={16} /> Voltar ao curso
      </button>
      {/* a chave garante que a posição de uma aula nunca é gravada em outra */}
      <Lesson key={lessonId} lessonId={lessonId} stage={stage} onOpenLesson={onOpenLesson} />
    </div>
  )
}

type LessonProps = {
  lessonId: string
  stage: RefObject<HTMLElement | null>
  onOpenLesson: (lessonId: string) => void
}

function Lesson({ lessonId, stage, onOpenLesson }: LessonProps): React.JSX.Element {
  const [playback, setPlayback] = useState<Playback | null>(null)
  const [error, setError] = useState<ErrorInfo | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    window.api.player.open(lessonId).then(
      (opened) => current && setPlayback(opened),
      (failure) => current && setError(describeError(errorCode(failure)))
    )
    return () => {
      current = false
    }
  }, [lessonId, attempt])

  function reload(): void {
    setError(null)
    setAttempt((n) => n + 1)
  }

  if (error) return <ErrorBox request={{ error, busy: false }} onRetry={reload} />
  if (!playback) return <ShelfLoader size="sm" />
  return <Video playback={playback} stage={stage} onOpenLesson={onOpenLesson} />
}

type VideoProps = Omit<LessonProps, 'lessonId'> & { playback: Playback }

function Video({ playback, stage, onOpenLesson }: VideoProps): React.JSX.Element {
  const { lessonId, courseId, nextLessonId } = playback
  const video = useRef<HTMLVideoElement>(null)
  // Antes de a retomada ser aplicada, o <video> diz 0: gravar isso apagaria a posição.
  const ready = useRef(false)
  const resumeAt = useRef(playback.resumeAtSec)
  const [attempt, setAttempt] = useState(0)
  const [speed, setSpeed] = useState(playback.speed)
  const [completed, setCompleted] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [countdown, setCountdown] = useState<number | null>(null)
  const external = useRequest()
  const [saver] = useState(
    () =>
      new ProgressSaver((position, duration) => {
        window.api.player.saveProgress(lessonId, position, duration).then(
          (saved) => {
            setCompleted(saved.completed)
            setSaveFailed(false)
          },
          () => setSaveFailed(true)
        )
      })
  )

  function flush(element: HTMLVideoElement | null): void {
    if (element && ready.current) saver.flush(element.currentTime, durationOf(element))
  }

  // Sair da tela, trocar de aula ou fechar a janela grava a posição.
  useLayoutEffect(() => {
    const element = video.current
    const save = (): void => flush(element)
    window.addEventListener('beforeunload', save)
    return () => {
      window.removeEventListener('beforeunload', save)
      save()
    }
    // flush só usa refs e o saver, que não mudam
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt])

  useEffect(() => {
    if (countdown === null || !nextLessonId) return
    if (countdown === 0) {
      onOpenLesson(nextLessonId)
      return
    }
    const timer = setTimeout(() => setCountdown(countdown - 1), 1000)
    return () => clearTimeout(timer)
  }, [countdown, nextLessonId, onOpenLesson])

  function toggleFullscreen(): void {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void stage.current?.requestFullscreen()
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent): void {
      const action = keyToAction(event.key)
      if (!action || event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target as Element
      if (target.closest('input, textarea, select, [contenteditable]')) return
      // espaço num botão é o próprio botão
      if (event.key === ' ' && target.closest('button')) return
      // na captura e sem propagar: o <video> focado não age uma segunda vez
      event.preventDefault()
      event.stopPropagation()

      const element = video.current
      if (action === 'back10' || action === 'fwd10') {
        if (element && ready.current) {
          element.currentTime += action === 'back10' ? -SKIP_SEC : SKIP_SEC
        }
        return
      }
      if (event.repeat) return
      if (action === 'fullscreen') toggleFullscreen()
      else if (action === 'next') {
        if (nextLessonId) onOpenLesson(nextLessonId)
      } else if (element) {
        // play() rejeita se a pausa chegar antes do primeiro quadro
        if (element.paused) element.play().catch(() => {})
        else element.pause()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  function changeSpeed(value: number): void {
    setSpeed(value)
    const element = video.current
    if (element) element.defaultPlaybackRate = element.playbackRate = value
    // a velocidade já vale agora; só a lembrança dela pode se perder
    window.api.player.setSpeed(courseId, value).catch(() => setSaveFailed(true))
  }

  function retry(): void {
    if (video.current && ready.current) resumeAt.current = video.current.currentTime
    flush(video.current)
    ready.current = false
    setFailure(null)
    setAttempt((n) => n + 1)
  }

  const openExternally = (): void =>
    void external.run(() => window.api.player.openExternally(lessonId))

  function toggleCompleted(): void {
    const next = !completed
    window.api.player.setCompleted(lessonId, next).then(
      () => {
        setCompleted(next)
        setSaveFailed(false)
      },
      () => setSaveFailed(true)
    )
  }

  return (
    <div className="player-grid">
      <div className="player-main">
        <div className="screen">
          <video
            key={attempt}
            ref={video}
            src={playback.url}
            autoPlay
            controls
            // a tela cheia é da moldura, para a contagem aparecer; a velocidade é do seletor
            controlsList="nofullscreen noplaybackrate nodownload"
            disablePictureInPicture
            onLoadedMetadata={(event) => {
              const element = event.currentTarget
              element.defaultPlaybackRate = element.playbackRate = speed
              element.currentTime = resumeAt.current
              ready.current = true
            }}
            onTimeUpdate={(event) => {
              const element = event.currentTarget
              if (ready.current) saver.tick(element.currentTime, durationOf(element))
            }}
            onPause={(event) => flush(event.currentTarget)}
            onPlay={() => setCountdown(null)}
            onSeeking={() => setCountdown(null)}
            onEnded={(event) => {
              flush(event.currentTarget)
              if (nextLessonId) setCountdown(COUNTDOWN_SEC)
            }}
            onError={(event) => {
              const { error } = event.currentTarget
              if (error) setFailure(failureOf(error))
            }}
          />
          {countdown !== null && (
            <div className="countdown" role="status">
              <p className="countdown-title">Próxima aula em {countdown}…</p>
              <button type="button" className="btn-ghost" onClick={() => setCountdown(null)}>
                Cancelar
              </button>
            </div>
          )}
          {failure && (
            <div className="failure" role="alert">
              <p className="failure-title">{FAILURES[failure]}</p>
              <div className="failure-actions">
                {failure !== 'unsupported' && (
                  <button type="button" className="btn-ghost" onClick={retry}>
                    Tentar de novo
                  </button>
                )}
                {failure !== 'network' && (
                  <button
                    type="button"
                    className="btn-ghost"
                    disabled={external.busy}
                    onClick={openExternally}
                  >
                    Baixar e abrir no player do sistema
                  </button>
                )}
              </div>
              {external.busy && (
                <>
                  <p className="dim">Baixando o vídeo inteiro… isso pode demorar.</p>
                  <progress aria-label="Baixando o vídeo" />
                </>
              )}
              <ErrorBox request={external} onRetry={openExternally} />
            </div>
          )}
        </div>
        <div className="controls">
          <button
            type="button"
            className="btn-ghost"
            disabled={!nextLessonId}
            onClick={() => nextLessonId && onOpenLesson(nextLessonId)}
          >
            Próxima (N)
          </button>
          <label className="speed">
            <span className="dim">Velocidade</span>
            <select
              value={speed}
              onChange={(event) => {
                changeSpeed(Number(event.target.value))
                // com o foco no seletor, setas e espaço mudariam a velocidade, não o vídeo
                event.currentTarget.blur()
              }}
            >
              {SPEEDS.map((value) => (
                <option key={value} value={value}>
                  {value.toLocaleString('pt-BR')}×
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn-ghost"
            // sem tomar o foco: o espaço continua pausando o vídeo
            onMouseDown={(event) => event.preventDefault()}
            onClick={toggleFullscreen}
          >
            Tela cheia (F)
          </button>
        </div>
        <div className="player-title">
          <h1>{playback.title}</h1>
          <button
            type="button"
            className="btn-ghost"
            aria-pressed={completed}
            // sem tomar o foco: o espaço continua pausando o vídeo
            onMouseDown={(event) => event.preventDefault()}
            onClick={toggleCompleted}
          >
            {completed && <Check size={16} />}
            {completed ? 'Concluída' : 'Marcar como concluída'}
          </button>
        </div>
        {saveFailed && <p role="alert">Não foi possível salvar o progresso.</p>}
        <p className="faint hint">Espaço: tocar/pausar · ← →: 10 s · N: próxima · F: tela cheia</p>
      </div>
      <div className="player-side">
        <SectionPanel courseId={courseId} lessonId={lessonId} onOpenLesson={onOpenLesson} />
        <LessonMaterials lessonId={lessonId} />
      </div>
    </div>
  )
}

type PanelProps = { courseId: string; lessonId: string; onOpenLesson: (lessonId: string) => void }

/** "Nesta seção": as aulas do módulo ou seção da aula atual. Só o banco local; sem ele, some. */
function SectionPanel({ courseId, lessonId, onOpenLesson }: PanelProps): React.JSX.Element | null {
  const [tree, setTree] = useState<CourseTree | null>(null)

  useEffect(() => {
    let current = true
    window.api.library.course(courseId).then(
      (loaded) => current && setTree(loaded),
      () => {}
    )
    return () => {
      current = false
    }
  }, [courseId, lessonId])

  const section = tree && sectionOf(tree, lessonId)
  if (!section) return null
  return (
    <aside className="gb glass section-panel" aria-label="Nesta seção">
      <h2>{section.title}</h2>
      {section.lessons.map((lesson) => {
        const current = lesson.id === lessonId
        const Icon = current ? Play : lesson.status === 'completed' ? Check : Circle
        return (
          <button
            key={lesson.id}
            type="button"
            className={current ? 'panel-lesson current' : 'panel-lesson'}
            aria-current={current ? 'true' : undefined}
            // sem tomar o foco: o espaço continua pausando o vídeo
            onMouseDown={(event) => event.preventDefault()}
            aria-label={`${heading(lesson)}, ${current ? 'aula atual' : lessonLabel(lesson)}`}
            onClick={() => !current && onOpenLesson(lesson.id)}
          >
            <Icon size={16} /> {heading(lesson)}
          </button>
        )
      })}
    </aside>
  )
}
