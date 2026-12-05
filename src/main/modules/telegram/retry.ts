type Sleep = (ms: number) => Promise<void>

const defaultSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// O FloodWaitError do GramJS traz errorMessage "FLOOD" (não "FLOOD_WAIT") e `seconds`.
function floodSeconds(error: unknown): number | null {
  const { errorMessage, seconds } = (error ?? {}) as { errorMessage?: unknown; seconds?: unknown }
  const isFlood = errorMessage === 'FLOOD' || errorMessage === 'FLOOD_WAIT'
  return isFlood && typeof seconds === 'number' ? seconds : null
}

async function waitOrThrow(
  error: unknown,
  sleep: Sleep,
  onWait?: (sec: number) => void
): Promise<void> {
  const seconds = floodSeconds(error)
  if (seconds === null) throw error
  onWait?.(seconds)
  await sleep(seconds * 1000)
}

export async function withFloodWait<T>(
  fn: () => Promise<T>,
  sleep: Sleep = defaultSleep,
  onWait?: (sec: number) => void
): Promise<T> {
  for (;;) {
    try {
      return await fn()
    } catch (error) {
      await waitOrThrow(error, sleep, onWait)
    }
  }
}

/**
 * Percorre uma fonte em ordem crescente de id. Depois de um FLOOD_WAIT, reabre a partir
 * do último id já entregue (`afterId` é exclusivo), sem recomeçar nem repetir.
 */
export async function* resumeOnFloodWait<T extends { id: number }>(
  open: (afterId: number) => AsyncIterable<T>,
  sleep: Sleep = defaultSleep,
  onWait?: (sec: number) => void
): AsyncIterable<T> {
  let lastId = 0
  for (;;) {
    try {
      for await (const item of open(lastId)) {
        if (item.id <= lastId) continue
        lastId = item.id
        yield item
      }
      return
    } catch (error) {
      await waitOrThrow(error, sleep, onWait)
    }
  }
}

export async function withFileRefRetry<T>(
  fn: () => Promise<T>,
  refresh: () => Promise<void>
): Promise<T> {
  try {
    return await fn()
  } catch (error) {
    const { errorMessage } = (error ?? {}) as { errorMessage?: unknown }
    if (errorMessage !== 'FILE_REFERENCE_EXPIRED') throw error
    await refresh()
    return fn()
  }
}
