import { describe, expect, it } from 'vitest'
import { createSerial } from '../../src/renderer/src/organize/serial'

describe('createSerial', () => {
  it('roda uma tarefa por vez, na ordem em que chegaram', async () => {
    const serial = createSerial()
    const log: string[] = []
    let releaseFirst: () => void = () => undefined
    const first = serial(async () => {
      log.push('1 começa')
      await new Promise<void>((resolve) => (releaseFirst = resolve))
      log.push('1 termina')
      return 1
    })
    const second = serial(async () => {
      log.push('2 começa')
      return 2
    })
    await Promise.resolve()
    expect(log).toEqual(['1 começa'])
    releaseFirst()
    expect(await first).toBe(1)
    expect(await second).toBe(2)
    expect(log).toEqual(['1 começa', '1 termina', '2 começa'])
  })

  it('uma tarefa que falha não trava a fila', async () => {
    const serial = createSerial()
    const failing = serial(async () => {
      throw new Error('falhou')
    })
    await expect(failing).rejects.toThrow('falhou')
    await expect(serial(async () => 'ok')).resolves.toBe('ok')
  })
})
