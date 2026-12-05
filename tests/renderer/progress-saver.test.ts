import { describe, expect, it } from 'vitest'
import { ProgressSaver } from '../../src/renderer/src/lib/progress-saver'

function setup(): { saver: ProgressSaver; saved: [number, number][]; at: (ms: number) => void } {
  let time = 0
  const saved: [number, number][] = []
  const saver = new ProgressSaver(
    (pos, dur) => saved.push([pos, dur]),
    5000,
    () => time
  )
  return { saver, saved, at: (ms) => (time = ms) }
}

describe('ProgressSaver', () => {
  it('tick saves at most once per interval', () => {
    const { saver, saved, at } = setup()
    saver.tick(1, 100)
    at(3000)
    saver.tick(4, 100)
    at(5000)
    saver.tick(6, 100)
    expect(saved).toEqual([
      [1, 100],
      [6, 100]
    ])
  })

  it('flush always saves and restarts the interval', () => {
    const { saver, saved, at } = setup()
    saver.flush(1, 100)
    saver.flush(2, 100)
    at(4999)
    saver.tick(3, 100)
    expect(saved).toEqual([
      [1, 100],
      [2, 100]
    ])
  })
})
