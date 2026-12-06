import type { PointerEvent, ReactNode } from 'react'
import { ShelfLogo } from './ShelfLogo'

type Props = {
  active: 'library' | 'import' | null
  onLibrary: () => void
  onImport: () => void
  children: ReactNode
}

// O brilho dos cartões `.gb` segue o ponteiro: grava a posição em --mx/--my.
function trackPointer(event: PointerEvent<HTMLDivElement>): void {
  const card = (event.target as Element).closest<HTMLElement>('.gb')
  if (!card) return
  const box = card.getBoundingClientRect()
  card.style.setProperty('--mx', `${event.clientX - box.left}px`)
  card.style.setProperty('--my', `${event.clientY - box.top}px`)
}

/** Sidebar, orbs de fundo e a área de conteúdo das telas de dentro do app. */
export function Shell({ active, onLibrary, onImport, children }: Props): React.JSX.Element {
  return (
    <div className="shell" onPointerMove={trackPointer}>
      <div className="orb shell-orb-a" aria-hidden="true" />
      <div className="orb shell-orb-b" aria-hidden="true" />
      <nav className="side" aria-label="Principal">
        <div className="brand">
          <ShelfLogo />
        </div>
        <button
          type="button"
          className="nt"
          aria-current={active === 'library' ? 'page' : undefined}
          onClick={onLibrary}
        >
          Biblioteca
        </button>
        <button
          type="button"
          className="nt"
          aria-current={active === 'import' ? 'page' : undefined}
          onClick={onImport}
        >
          Importar curso
        </button>
      </nav>
      <main className="panel">{children}</main>
    </div>
  )
}
