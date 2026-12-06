import type { PointerEvent } from 'react'

/** O brilho dos cartões `.gb` segue o ponteiro: grava a posição em --mx/--my. */
export function trackPointer(event: PointerEvent<HTMLElement>): void {
  const card = (event.target as Element).closest<HTMLElement>('.gb')
  if (!card) return
  const box = card.getBoundingClientRect()
  card.style.setProperty('--mx', `${event.clientX - box.left}px`)
  card.style.setProperty('--my', `${event.clientY - box.top}px`)
}
