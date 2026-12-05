// Módulo puro: o GramJS cumpre esperas de até 60 s sem avisar; só o silêncio as denuncia.
const STALL_MS = 5000

export type StallWatch = {
  /** Chegou progresso: recomeça a contagem. */
  progress(): void
  /** A análise terminou ou foi abandonada. */
  stop(): void
}

export function watchStall(onChange: (stalled: boolean) => void): StallWatch {
  let stopped = false
  let timer: ReturnType<typeof setTimeout>
  const arm = (): void => {
    timer = setTimeout(onChange, STALL_MS, true)
  }
  arm()

  return {
    progress() {
      if (stopped) return
      clearTimeout(timer)
      onChange(false)
      arm()
    },
    stop() {
      stopped = true
      clearTimeout(timer)
      onChange(false)
    }
  }
}
