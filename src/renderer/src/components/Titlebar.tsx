import { ShelfLogo } from './ShelfLogo'

/** Faixa no topo da janela: arrasta a janela e leva a marca. Os botões vêm do sistema. */
export function Titlebar(): React.JSX.Element {
  return (
    <header className="titlebar" aria-hidden="true">
      <ShelfLogo />
    </header>
  )
}
