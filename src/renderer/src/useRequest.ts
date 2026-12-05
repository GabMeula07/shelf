import { useEffect, useRef, useState, type RefObject } from 'react'
import { describeError, errorCode, type ErrorInfo } from './errors/messages'

type Task = () => Promise<void>

export type Request = {
  busy: boolean
  error: ErrorInfo | null
  run(task: Task): Promise<void>
  clear(): void
}

/** Um pedido por vez: a trava é uma ref porque `busy` só muda no próximo render. */
export function useRequest(): Request {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ErrorInfo | null>(null)
  const running = useRef(false)

  async function run(task: Task): Promise<void> {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError(null)
    try {
      await task()
    } catch (failure) {
      setError(describeError(errorCode(failure)))
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  return {
    busy,
    error,
    run,
    clear: () => setError(null)
  }
}

/** Devolve o foco ao campo depois de um erro: ele o perde ao ser desabilitado. */
export function useRefocus({ busy, error }: Request): RefObject<HTMLInputElement | null> {
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (error && !busy) input.current?.focus()
  }, [busy, error])
  return input
}
