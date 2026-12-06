import { afterEach, describe, expect, it, vi, type Mock } from 'vitest'
import { quitAfter } from '../../../src/main/platform/shutdown'

const deferred = (): { promise: Promise<void>; resolve: () => void } => {
  let resolve = (): void => {}
  const promise = new Promise<void>((res) => (resolve = res))
  return { promise, resolve }
}

const event = (): { preventDefault: Mock<() => void> } => ({ preventDefault: vi.fn() })

afterEach(() => vi.restoreAllMocks())

describe('quitAfter', () => {
  it('holds the first quit until the cleanup finishes, then quits', async () => {
    const work = deferred()
    const quit = vi.fn()
    const onQuit = quitAfter(() => work.promise, quit)
    const first = event()
    onQuit(first)
    expect(first.preventDefault).toHaveBeenCalledOnce()
    await Promise.resolve()
    expect(quit).not.toHaveBeenCalled()
    work.resolve()
    await vi.waitFor(() => expect(quit).toHaveBeenCalledOnce())
  })

  it('runs the cleanup once when quit is requested again meanwhile', async () => {
    const work = deferred()
    const cleanup = vi.fn(() => work.promise)
    const onQuit = quitAfter(cleanup, vi.fn())
    const [a, b] = [event(), event()]
    onQuit(a)
    onQuit(b)
    expect(cleanup).toHaveBeenCalledOnce()
    expect(a.preventDefault).toHaveBeenCalledOnce()
    expect(b.preventDefault).toHaveBeenCalledOnce()
    work.resolve()
  })

  it('lets the quit through after the cleanup', async () => {
    const quit = vi.fn()
    const cleanup = vi.fn(async () => {})
    const onQuit = quitAfter(cleanup, quit)
    onQuit(event())
    await vi.waitFor(() => expect(quit).toHaveBeenCalledOnce())
    const last = event()
    onQuit(last)
    expect(last.preventDefault).not.toHaveBeenCalled()
    expect(cleanup).toHaveBeenCalledOnce()
  })

  it('quits even when the cleanup fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const quit = vi.fn()
    const onQuit = quitAfter(() => Promise.reject(new Error('boom')), quit)
    onQuit(event())
    await vi.waitFor(() => expect(quit).toHaveBeenCalledOnce())
    expect(console.error).toHaveBeenCalled()
  })
})
