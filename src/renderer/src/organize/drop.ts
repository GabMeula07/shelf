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

/**
 * Com o item arrastado fora do lugar, os vizinhos da mesma lista deslizam para abrir o espaço.
 * `rects` são todos os itens da lista (o arrastado em `homeIndex`, ou `null` se veio de outra
 * lista), `height` a altura dele e `index` onde cai, entre os demais. Devolve quanto cada item
 * (pelo índice em `rects`) desce (+) ou sobe (−) e onde o espaço começa. Mede pelas alturas reais.
 */
export function slideLayout(
  rects: Rect[],
  homeIndex: number | null,
  height: number,
  index: number
): { shifts: Map<number, number>; slotTop: number } {
  const others = rects.map((rect, i) => ({ rect, i })).filter(({ i }) => i !== homeIndex)
  const gap = rects.length > 1 ? Math.max(0, rects[1].top - rects[0].bottom) : 0
  const shifts = new Map<number, number>()
  let y = rects[0]?.top ?? 0
  let slotTop = y
  for (let k = 0; k <= others.length; k++) {
    if (k === index) {
      slotTop = y
      y += height + gap
    }
    if (k < others.length) {
      const { rect, i } = others[k]
      const dy = y - rect.top
      if (Math.abs(dy) > 0.5) shifts.set(i, dy)
      y += rect.bottom - rect.top + gap
    }
  }
  return { shifts, slotTop }
}

/**
 * Onde a linha de soltar fica quando os vizinhos NÃO deslizam (outra lista, ou movimento
 * reduzido): no layout parado, logo acima do item que vem depois ou abaixo do último.
 */
export function staticSlotTop(
  rects: Rect[],
  homeIndex: number | null,
  index: number,
  emptyTop: number
): number {
  const others = rects.filter((_, i) => i !== homeIndex)
  if (index < others.length) return others[index].top - 2
  return others.length > 0 ? others[others.length - 1].bottom + 2 : emptyTop + 2
}
