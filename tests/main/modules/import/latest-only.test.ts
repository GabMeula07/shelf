import { describe, expect, it, vi } from 'vitest'
import { LatestOnly, whileCurrent } from '../../../../src/main/modules/import/latest-only'

describe('LatestOnly', () => {
  it('aborts the previous run when a new one starts', () => {
    const latest = new LatestOnly()
    const first = latest.next()
    const second = latest.next()
    expect(first.aborted).toBe(true)
    expect(second.aborted).toBe(false)
  })

  it('aborts the current run on cancel, and cancel without a run is harmless', () => {
    const latest = new LatestOnly()
    latest.cancel()
    const signal = latest.next()
    latest.cancel()
    expect(signal.aborted).toBe(true)
    expect(latest.next().aborted).toBe(false)
  })
})

describe('whileCurrent', () => {
  it('drops events once the run is aborted', () => {
    const controller = new AbortController()
    const send = vi.fn<(value: number) => void>()
    const emit = whileCurrent(controller.signal, send)
    emit(1)
    controller.abort()
    emit(2)
    expect(send.mock.calls).toEqual([[1]])
  })
})
