// Módulo puro: só a execução mais recente vale; começar outra aborta a anterior.
export class LatestOnly {
  private controller: AbortController | null = null

  next(): AbortSignal {
    this.cancel()
    this.controller = new AbortController()
    return this.controller.signal
  }

  cancel(): void {
    this.controller?.abort()
  }
}

/** `send` que se cala depois do abort. */
export function whileCurrent<A extends unknown[]>(
  signal: AbortSignal,
  send: (...args: A) => void
): (...args: A) => void {
  return (...args) => {
    if (!signal.aborted) send(...args)
  }
}
