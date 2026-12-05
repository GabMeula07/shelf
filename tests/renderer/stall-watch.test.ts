import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { watchStall } from '../../src/renderer/src/stall-watch'

describe('watchStall', () => {
  const onChange = vi.fn<(stalled: boolean) => void>()

  beforeEach(() => {
    vi.useFakeTimers()
    onChange.mockClear()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('reports a stall after 5 s without progress, even before the first one', () => {
    watchStall(onChange)
    vi.advanceTimersByTime(4999)
    expect(onChange).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onChange.mock.calls).toEqual([[true]])
  })

  it('restarts the count on each progress and clears the stall', () => {
    const watch = watchStall(onChange)
    vi.advanceTimersByTime(4000)
    watch.progress()
    vi.advanceTimersByTime(4000)
    expect(onChange).not.toHaveBeenCalledWith(true)
    vi.advanceTimersByTime(1000)
    watch.progress()
    expect(onChange.mock.calls.slice(-2)).toEqual([[true], [false]])
    vi.advanceTimersByTime(5000)
    expect(onChange).toHaveBeenLastCalledWith(true)
  })

  it('clears the stall on stop and leaves no timer behind', () => {
    const watch = watchStall(onChange)
    vi.advanceTimersByTime(5000)
    watch.stop()
    expect(onChange).toHaveBeenLastCalledWith(false)
    expect(vi.getTimerCount()).toBe(0)
    onChange.mockClear()
    watch.progress()
    vi.advanceTimersByTime(10000)
    expect(onChange).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})
