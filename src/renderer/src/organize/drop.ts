// Módulo puro (sem React nem DOM): decide onde um item arrastado cai e que comando isso vira.

export type Rect = { left: number; top: number; right: number; bottom: number }

export type Dragged =
  | { type: 'lesson'; id: string }
  | { type: 'node'; id: string; kind: 'module' | 'section'; hasChildren: boolean }

/**
 * Uma lista onde se pode soltar. `parentKind` 'root' com `holds: 'nodes'` é a lista de módulos;
 * com `holds: 'lessons'` é "Sem módulo".
 */
export type Zone = {
  parentId: string | null
  holds: 'lessons' | 'nodes'
  parentKind: 'module' | 'section' | 'root'
  rect: Rect
}

export type Command =
  | { op: 'moveLesson'; id: string; nodeId: string | null; position: number }
  | { op: 'moveNode'; id: string; parentId: string | null; position: number }

/** O índice de inserção entre os irmãos: antes do primeiro cujo ponto médio está abaixo do ponteiro. */
export function dropIndex(rects: Rect[], pointerY: number): number {
  const at = rects.findIndex((r) => pointerY < (r.top + r.bottom) / 2)
  return at === -1 ? rects.length : at
}

export function zoneAccepts(zone: Zone, dragged: Dragged): boolean {
  if (dragged.type === 'lesson') return zone.holds === 'lessons'
  if (zone.holds !== 'nodes' || zone.parentId === dragged.id) return false
  if (zone.parentKind === 'root') return true
  // dentro de um módulo o nó vira seção, e seção não tem filhos
  return zone.parentKind === 'module' && !dragged.hasChildren
}

const area = ({ left, top, right, bottom }: Rect): number => (right - left) * (bottom - top)

const contains = (r: Rect, x: number, y: number): boolean =>
  x >= r.left && x <= r.right && y >= r.top && y <= r.bottom

/** A menor zona que aceita o item e contém o ponto, ou `null`. */
export function pickZone<Z extends Zone>(
  zones: Z[],
  dragged: Dragged,
  x: number,
  y: number
): Z | null {
  let best: Z | null = null
  for (const zone of zones) {
    if (!zoneAccepts(zone, dragged) || !contains(zone.rect, x, y)) continue
    if (!best || area(zone.rect) < area(best.rect)) best = zone
  }
  return best
}

export function toCommand(dragged: Dragged, zone: Zone, position: number): Command {
  return dragged.type === 'lesson'
    ? { op: 'moveLesson', id: dragged.id, nodeId: zone.parentId, position }
    : { op: 'moveNode', id: dragged.id, parentId: zone.parentId, position }
}
