export type PlayerAction = 'toggle' | 'back10' | 'fwd10' | 'next' | 'fullscreen'

const ACTIONS = new Map<string, PlayerAction>([
  [' ', 'toggle'],
  ['ArrowLeft', 'back10'],
  ['ArrowRight', 'fwd10'],
  ['n', 'next'],
  ['N', 'next'],
  ['f', 'fullscreen'],
  ['F', 'fullscreen']
])

export function keyToAction(key: string): PlayerAction | null {
  return ACTIONS.get(key) ?? null
}
