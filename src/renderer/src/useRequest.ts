import { useRef, useState } from 'react'
import { describeError, errorCode, type ErrorInfo } from './errors/messages'

type Task = () => Promise<void>

export type Request = {
  busy: boolean
  error: ErrorInfo | null
  run(task: Task): Promise<void>
  retry(): void
  clear(): void
}

/** Um pedido por vez: a trava é uma ref porque `busy` só muda no próximo render. */
export function useRequest(): Request {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ErrorInfo | null>(null)
  const running = useRef(false)
  const last = useRef<Task | null>(null)

  async function run(task: Task): Promise<void> {
    if (running.current) return
    running.current = true
    last.current = task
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
    retry: () => {
      if (last.current) void run(last.current)
    },
    clear: () => setError(null)
  }
}
