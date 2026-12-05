import { describe, expect, it, vi } from 'vitest'
import { startImport } from '../../src/renderer/src/import-job'
import type { ChatSummary } from '../../src/shared/api'
import type { ImportSummary } from '../../src/shared/types'

const chat: ChatSummary = {
  peer: { kind: 'channel', id: '1', accessHash: '2' },
  title: 'Curso',
  kind: 'channel'
}
const summary = { draftId: 'd1' } as ImportSummary

function setup(): {
  api: Parameters<typeof startImport>[0]
  on: Parameters<typeof startImport>[2]
  resolve: (value: ImportSummary) => void
  reject: (error: Error) => void
} {
  let resolve!: (value: ImportSummary) => void
  let reject!: (error: Error) => void
  const pending = new Promise<ImportSummary>((ok, no) => {
    resolve = ok
    reject = no
  })
  const api = {
    analyze: vi.fn(() => pending),
    cancelAnalyze: vi.fn(async () => {}),
    discard: vi.fn(async () => {})
  }
  const on = {
    done: vi.fn<(summary: ImportSummary) => void>(),
    failed: vi.fn<(error: unknown) => void>()
  }
  return { api, on, resolve, reject }
}

const settle = (): Promise<void> => new Promise((ok) => setTimeout(ok))

describe('startImport', () => {
  it('delivers the summary and discards the draft on cancel, once', async () => {
    const { api, on, resolve } = setup()
    const job = startImport(api, chat, on)
    resolve(summary)
    await settle()
    expect(on.done).toHaveBeenCalledWith(summary)
    expect(api.discard).not.toHaveBeenCalled()
    job.cancel()
    job.cancel()
    expect(vi.mocked(api.discard).mock.calls).toEqual([['d1']])
  })

  it('swallows a late result and discards its draft', async () => {
    const { api, on, resolve } = setup()
    startImport(api, chat, on).cancel()
    resolve(summary)
    await settle()
    expect(on.done).not.toHaveBeenCalled()
    expect(vi.mocked(api.discard).mock.calls).toEqual([['d1']])
  })

  it('swallows a late failure', async () => {
    const { api, on, reject } = setup()
    startImport(api, chat, on).cancel()
    reject(new Error('NO_VIDEOS'))
    await settle()
    expect(on.failed).not.toHaveBeenCalled()
    expect(api.discard).not.toHaveBeenCalled()
  })

  it('reports a failure that is still wanted', async () => {
    const { api, on, reject } = setup()
    startImport(api, chat, on)
    reject(new Error('NO_VIDEOS'))
    await settle()
    expect(on.failed).toHaveBeenCalledWith(new Error('NO_VIDEOS'))
  })
})

describe('cancelAnalyze', () => {
  it('is asked once when cancelling while the analysis runs', () => {
    const { api, on } = setup()
    const job = startImport(api, chat, on)
    job.cancel()
    job.cancel()
    expect(api.cancelAnalyze).toHaveBeenCalledTimes(1)
  })

  it('is not asked after the analysis settled', async () => {
    for (const finish of ['resolve', 'reject'] as const) {
      const run = setup()
      const job = startImport(run.api, chat, run.on)
      if (finish === 'resolve') run.resolve(summary)
      else run.reject(new Error('NO_VIDEOS'))
      await settle()
      job.cancel()
      expect(run.api.cancelAnalyze).not.toHaveBeenCalled()
    }
  })
})
