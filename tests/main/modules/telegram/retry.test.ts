import { describe, expect, it, vi } from 'vitest'
import { errors } from 'telegram'
import {
  resumeOnFloodWait,
  withFileRefRetry,
  withFloodWait
} from '../../../../src/main/modules/telegram/retry'

const flood = (seconds: number): unknown => ({ errorMessage: 'FLOOD_WAIT', seconds })
const noSleep = (): Promise<void> => Promise.resolve()

describe('withFloodWait', () => {
  it('waits the requested time and retries', async () => {
    const fn = vi.fn().mockRejectedValueOnce(flood(7)).mockResolvedValue('ok')
    const sleep = vi.fn(noSleep)
    const onWait = vi.fn()
    await expect(withFloodWait(fn, sleep, onWait)).resolves.toBe('ok')
    expect(sleep).toHaveBeenCalledWith(7000)
    expect(onWait).toHaveBeenCalledWith(7)
  })

  it('handles the error GramJS really throws', async () => {
    const real = new errors.FloodWaitError({ request: undefined as never, capture: 3 })
    const fn = vi.fn().mockRejectedValueOnce(real).mockResolvedValue('ok')
    const sleep = vi.fn(noSleep)
    await expect(withFloodWait(fn, sleep)).resolves.toBe('ok')
    expect(sleep).toHaveBeenCalledWith(3000)
  })

  it('rethrows other errors without sleeping', async () => {
    const error = { errorMessage: 'CHANNEL_PRIVATE' }
    const sleep = vi.fn(noSleep)
    await expect(withFloodWait(() => Promise.reject(error), sleep)).rejects.toBe(error)
    expect(sleep).not.toHaveBeenCalled()
  })
})

describe('withFileRefRetry', () => {
  const expired = { errorMessage: 'FILE_REFERENCE_EXPIRED' }

  it('refreshes once and returns the second result', async () => {
    const fn = vi.fn().mockRejectedValueOnce(expired).mockResolvedValue('second')
    const refresh = vi.fn(noSleep)
    await expect(withFileRefRetry(fn, refresh)).resolves.toBe('second')
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('gives up if it expires again after the refresh', async () => {
    const fn = vi.fn().mockRejectedValue(expired)
    const refresh = vi.fn(noSleep)
    await expect(withFileRefRetry(fn, refresh)).rejects.toBe(expired)
    expect(fn).toHaveBeenCalledTimes(2)
    expect(refresh).toHaveBeenCalledTimes(1)
  })
})

describe('resumeOnFloodWait', () => {
  // Fonte falsa: ids em ordem crescente, `afterId` exclusivo, falhas programadas.
  function fakeSource(
    ids: number[],
    failures: { before: number; error: unknown }[]
  ): { open: (afterId: number) => AsyncIterable<{ id: number }>; opened: number[] } {
    const opened: number[] = []
    async function* open(afterId: number): AsyncIterable<{ id: number }> {
      opened.push(afterId)
      for (const id of ids.filter((i) => i > afterId)) {
        if (failures[0]?.before === id) throw failures.shift()!.error
        yield { id }
      }
    }
    return { open, opened }
  }

  async function collect(source: AsyncIterable<{ id: number }>): Promise<number[]> {
    const out: number[] = []
    for await (const item of source) out.push(item.id)
    return out
  }

  it('resumes after the last yielded id, with no duplicates or gaps', async () => {
    const source = fakeSource(
      [1, 2, 5, 8, 9],
      [
        { before: 5, error: flood(2) },
        { before: 9, error: flood(4) }
      ]
    )
    const sleep = vi.fn(noSleep)
    const onWait = vi.fn()
    await expect(collect(resumeOnFloodWait(source.open, sleep, onWait))).resolves.toEqual([
      1, 2, 5, 8, 9
    ])
    expect(source.opened).toEqual([0, 2, 8])
    expect(sleep.mock.calls).toEqual([[2000], [4000]])
    expect(onWait.mock.calls).toEqual([[2], [4]])
  })

  it('drops items the source repeats after reopening', async () => {
    let calls = 0
    async function* open(): AsyncIterable<{ id: number }> {
      yield { id: 1 }
      yield { id: 2 }
      if (calls++ === 0) throw flood(1)
      yield { id: 3 }
    }
    await expect(collect(resumeOnFloodWait(open, noSleep))).resolves.toEqual([1, 2, 3])
  })

  it('propagates other errors', async () => {
    const error = new Error('boom')
    const source = fakeSource([1, 2], [{ before: 2, error }])
    await expect(collect(resumeOnFloodWait(source.open, noSleep))).rejects.toBe(error)
  })
})
