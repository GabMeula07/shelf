import { describe, expect, it, vi } from 'vitest'
import { STARTUP_FAILED, startOrQuit } from '../../../src/main/platform/startup'

describe('startOrQuit', () => {
  it('opens the window after the services start', async () => {
    const ui = { openWindow: vi.fn(), showError: vi.fn(), quit: vi.fn() }
    await startOrQuit(async () => {}, ui)
    expect(ui.openWindow).toHaveBeenCalled()
    expect(ui.showError).not.toHaveBeenCalled()
    expect(ui.quit).not.toHaveBeenCalled()
  })

  it('explains in Portuguese and quits when the services fail, without the error details', async () => {
    const ui = { openWindow: vi.fn(), showError: vi.fn(), quit: vi.fn() }
    await startOrQuit(async () => {
      throw new Error('EACCES /home/alguem/segredo.db api_hash=abc')
    }, ui)
    expect(ui.openWindow).not.toHaveBeenCalled()
    expect(ui.showError).toHaveBeenCalledWith(STARTUP_FAILED.title, STARTUP_FAILED.message)
    expect(JSON.stringify(ui.showError.mock.calls)).not.toMatch(/segredo|api_hash|EACCES/)
    expect(ui.quit).toHaveBeenCalled()
  })

  it('still quits if the dialog itself fails', async () => {
    const ui = {
      openWindow: vi.fn(),
      showError: vi.fn(() => {
        throw new Error('no display')
      }),
      quit: vi.fn()
    }
    await startOrQuit(async () => {
      throw new Error('boom')
    }, ui)
    expect(ui.quit).toHaveBeenCalled()
  })
})
