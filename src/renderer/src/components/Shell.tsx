import type { ReactNode } from 'react'
import { trackPointer } from '../lib/glow'
import { ShelfLogo } from './ShelfLogo'

type Props = {
  active: 'library' | 'import' | 'settings' | null
  onLibrary: () => void
  onImport: () => void
  onSettings: () => void
  children: ReactNode
}

/** Sidebar, orbs de fundo e a área de conteúdo das telas de dentro do app. */
export function Shell({
  active,
  onLibrary,
  onImport,
  onSettings,
  children
}: Props): React.JSX.Element {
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
        <button
          type="button"
          className="nt"
          aria-current={active === 'settings' ? 'page' : undefined}
          onClick={onSettings}
        >
          Configurações
        </button>
      </nav>
      <main className="panel">{children}</main>
    </div>
  )
}
