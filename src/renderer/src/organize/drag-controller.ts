// Liga o anime.js (createDraggable) à árvore do Organizar. A decisão de onde o item cai é de
// drop.ts (puro); aqui ficam o DOM, o movimento e as animações.
import { animate, createDraggable, type Draggable } from 'animejs'
import {
  dropIndex,
  pickZone,
  toCommand,
  type Command,
  type Dragged,
  type Rect,
  type Zone
} from './drop'

type LiveZone = Zone & {
  el: HTMLElement
  /** Os itens arrastáveis da lista, em ordem (inclui o que está sendo arrastado). */
  items: HTMLElement[]
  rects: Rect[]
  /** Onde se mede o ponteiro contra cada item: o cabeçalho, nos blocos altos (módulo, seção). */
  probes: Rect[]
  /** Zona de cabeçalho: solta sempre no fim, e essa é a posição. */
  appendAt: number | null
}

type Target = { zone: LiveZone; index: number; home: boolean }

type Session = {
  el: HTMLElement
  dragged: Dragged
  zones: LiveZone[]
  homeZone: LiveZone | null
  homeIndex: number
  height: number
  rootTop: number
  target: Target | null
  shifts: Map<HTMLElement, number>
}

export type DragController = { refresh(): void; destroy(): void }

const ITEM = '[data-drag-item]'
const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches

function pageRect(el: Element): Rect {
  const r = el.getBoundingClientRect()
  return {
    left: r.left + scrollX,
    top: r.top + scrollY,
    right: r.right + scrollX,
    bottom: r.bottom + scrollY
  }
}

function readDragged(el: HTMLElement): Dragged {
  const { dragType, dragId = '', dragKind, hasChildren } = el.dataset
  return dragType === 'lesson'
    ? { type: 'lesson', id: dragId }
    : {
        type: 'node',
        id: dragId,
        kind: dragKind === 'section' ? 'section' : 'module',
        hasChildren: hasChildren === 'true'
      }
}

function readZones(root: HTMLElement): LiveZone[] {
  const zones: LiveZone[] = []
  root.querySelectorAll<HTMLElement>('[data-drop-zone]').forEach((el) => {
    const items = [...el.children].filter((c): c is HTMLElement => c.matches(ITEM))
    zones.push({
      el,
      parentId: el.dataset.parentId || null,
      holds: el.dataset.holds === 'nodes' ? 'nodes' : 'lessons',
      parentKind: (el.dataset.parentKind as Zone['parentKind']) ?? 'root',
      rect: pageRect(el),
      items,
      rects: items.map(pageRect),
      probes: items.map((item) => pageRect(item.querySelector(':scope > .org-head') ?? item)),
      appendAt: null
    })
  })
  root.querySelectorAll<HTMLElement>('[data-drop-header]').forEach((el) => {
    zones.push({
      el,
      parentId: el.dataset.nodeId ?? null,
      holds: 'lessons',
      parentKind: el.dataset.nodeKind === 'section' ? 'section' : 'module',
      rect: pageRect(el),
      items: [],
      rects: [],
      probes: [],
      appendAt: Number(el.dataset.lessonCount ?? 0)
    })
  })
  return zones
}

/**
 * `onCommand` roda o comando e rejeita se ele falhar; a árvore nova chega por `refresh()`.
 * Chame `refresh()` depois de cada render da árvore.
 */
export function createDragController(
  root: HTMLElement,
  onCommand: (command: Command) => Promise<void>
): DragController {
  let draggables: Draggable[] = []
  let session: Session | null = null
  let pending: { id: string; type: string; rect: DOMRect } | null = null

  const line = document.createElement('div')
  line.className = 'org-drop-line'
  line.hidden = true
  root.append(line)

  function clearShifts(instant: boolean): void {
    if (instant) root.classList.add('org-instant')
    root.querySelectorAll<HTMLElement>(ITEM).forEach((el) => el.style.removeProperty('--shift'))
    root.querySelectorAll('.is-drop-target, .is-drop-zone').forEach((el) => {
      el.classList.remove('is-drop-target', 'is-drop-zone')
    })
    line.hidden = true
    if (instant) requestAnimationFrame(() => root.classList.remove('org-instant'))
  }

  /**
   * Dentro da mesma lista, os vizinhos deslizam para abrir o espaço do item, medidos pelas
   * alturas reais (módulos e seções têm alturas diferentes). Entre listas o layout não mexe:
   * quem abre espaço empurraria o que vem depois da lista.
   */
  function layoutFor(
    s: Session,
    zone: LiveZone,
    index: number
  ): { shifts: Map<HTMLElement, number>; slotTop: number } {
    const others = zone.items
      .map((el, i) => ({ el, rect: zone.rects[i] }))
      .filter((x) => x.el !== s.el)
    const gap = zone.rects.length > 1 ? Math.max(0, zone.rects[1].top - zone.rects[0].bottom) : 0
    const shifts = new Map<HTMLElement, number>()
    let y = zone.rects[0]?.top ?? zone.rect.top
    let slotTop = y
    for (let k = 0; k <= others.length; k++) {
      if (k === index) {
        slotTop = y
        y += s.height + gap
      }
      if (k < others.length) {
        const { el, rect } = others[k]
        const dy = y - rect.top
        if (Math.abs(dy) > 0.5) shifts.set(el, dy)
        y += rect.bottom - rect.top + gap
      }
    }
    return { shifts, slotTop }
  }

  function showTarget(s: Session, target: Target | null): void {
    root.querySelectorAll('.is-drop-target, .is-drop-zone').forEach((el) => {
      el.classList.remove('is-drop-target', 'is-drop-zone')
    })
    let next = new Map<HTMLElement, number>()
    let lineTop: number | null = null
    if (target) {
      const { zone, index } = target
      if (zone.appendAt !== null) {
        zone.el.classList.add('is-drop-target')
      } else if (zone === s.homeZone) {
        const layout = layoutFor(s, zone, index)
        next = layout.shifts
        lineTop = layout.slotTop - 2
      } else {
        zone.el.classList.add('is-drop-zone')
        const rects = zone.rects
        lineTop =
          index < rects.length
            ? rects[index].top - 2
            : rects.length > 0
              ? rects[rects.length - 1].bottom + 2
              : zone.rect.top + 2
      }
    }
    if (!reducedMotion()) {
      for (const el of s.shifts.keys()) if (!next.has(el)) el.style.removeProperty('--shift')
      for (const [el, dy] of next) el.style.setProperty('--shift', `${dy}px`)
      s.shifts = next
    }
    if (target && lineTop !== null) {
      line.style.top = `${lineTop - s.rootTop}px`
      line.style.left = `${target.zone.rect.left - pageRect(root).left}px`
      line.style.width = `${target.zone.rect.right - target.zone.rect.left}px`
      line.hidden = false
    } else {
      line.hidden = true
    }
  }

  function pointerOf(d: Draggable): { x: number; y: number } {
    const r = pageRect(d.$trigger)
    return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }
  }

  function grab(d: Draggable): void {
    if (pending) return
    const el = d.$target
    const dragged = readDragged(el)
    const zones = readZones(root)
    const homeZone = zones.find((z) => z.items.includes(el)) ?? null
    const homeIndex = homeZone ? homeZone.items.indexOf(el) : -1
    const rect = pageRect(el)
    session = {
      el,
      dragged,
      zones,
      homeZone,
      homeIndex,
      height: rect.bottom - rect.top,
      rootTop: pageRect(root).top,
      target: null,
      shifts: new Map()
    }
    root.dataset.dragging = dragged.type
    el.classList.add('is-lifted')
  }

  function drag(d: Draggable): void {
    const s = session
    if (!s) return
    const { x, y } = pointerOf(d)
    const zone = pickZone(s.zones, s.dragged, x, y)
    if (!zone) {
      if (s.target) {
        s.target = null
        showTarget(s, null)
      }
      return
    }
    const others = zone.probes.filter((_, i) => zone.items[i] !== s.el)
    const index = zone.appendAt !== null ? zone.appendAt : dropIndex(others, y)
    const home = zone === s.homeZone && zone.appendAt === null && index === s.homeIndex
    if (s.target && s.target.zone === zone && s.target.index === index) return
    s.target = { zone, index, home }
    showTarget(s, home ? null : s.target)
  }

  /** O item volta ao lugar de onde saiu, e os vizinhos também. */
  function returnHome(d: Draggable, s: Session): void {
    showTarget(s, null)
    s.el.classList.remove('is-lifted')
    delete root.dataset.dragging
    if (reducedMotion()) {
      d.reset()
      return
    }
    animate(s.el, {
      translateX: 0,
      translateY: 0,
      duration: 320,
      ease: 'outQuint',
      onComplete: () => d.reset()
    })
  }

  function release(d: Draggable): void {
    const s = session
    session = null
    if (!s) return
    const t = s.target
    // `d.dragged` já foi zerado aqui; `target` só existe se houve arrasto
    if (!t || t.home) {
      returnHome(d, s)
      return
    }
    // a posição conta a lista com o item dentro: depois do lugar dele, um a mais
    const sameList = t.zone === s.homeZone
    const position = sameList && t.index >= s.homeIndex ? t.index + 1 : t.index
    const command = toCommand(s.dragged, t.zone, t.zone.appendAt ?? position)
    pending = { id: s.dragged.id, type: s.dragged.type, rect: s.el.getBoundingClientRect() }
    root.dataset.busy = 'true'
    onCommand(command).catch(() => {
      // o banco não mudou: tudo volta ao lugar
      pending = null
      delete root.dataset.busy
      returnHome(d, s)
    })
  }

  function destroyAll(): void {
    draggables.forEach((d) => d.revert())
    draggables = []
  }

  function refresh(): void {
    destroyAll()
    clearShifts(true)
    root.querySelectorAll('.is-lifted').forEach((el) => el.classList.remove('is-lifted'))
    delete root.dataset.dragging
    delete root.dataset.busy

    if (pending) {
      const { id, type, rect } = pending
      pending = null
      const el = root.querySelector<HTMLElement>(`[data-drag-type="${type}"][data-drag-id="${id}"]`)
      if (el && !reducedMotion()) {
        const now = el.getBoundingClientRect()
        el.classList.add('is-lifted')
        // `translate` (e não `transform`): o novo Draggable do mesmo elemento usa o `transform`
        animate(el, {
          translate: [`${rect.left - now.left}px ${rect.top - now.top}px`, '0px 0px'],
          duration: 340,
          ease: 'outQuint',
          onComplete: () => {
            el.classList.remove('is-lifted')
            el.style.removeProperty('translate')
          }
        })
      }
    }

    root.querySelectorAll<HTMLElement>(ITEM).forEach((el) => {
      const trigger = el.querySelector<HTMLElement>(
        ':scope > [data-drag-handle], :scope > .org-head > [data-drag-handle]'
      )
      if (!trigger) return
      draggables.push(
        createDraggable(el, {
          trigger,
          x: true,
          y: true,
          // sem inércia: o item para onde o ponteiro o largou, e quem decide o resto é o comando
          maxVelocity: 0,
          onGrab: grab,
          onDrag: drag,
          onRelease: release
        })
      )
    })
  }

  return {
    refresh,
    destroy() {
      destroyAll()
      clearShifts(true)
      line.remove()
    }
  }
}
