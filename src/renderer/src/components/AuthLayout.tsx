import type { ReactNode } from 'react'
import { trackPointer } from '../lib/glow'
import { ShelfStackedLogo } from './ShelfStackedLogo'

type Props = {
  /** Passo do primeiro acesso, de 1 a 4: API, telefone, código, senha. */
  step: 1 | 2 | 3 | 4
  heading: string
  help: ReactNode
  children: ReactNode
}

/** Cartão central do primeiro acesso, com a marca, o passo atual e o aviso de privacidade. */
export function AuthLayout({ step, heading, help, children }: Props): React.JSX.Element {
  return (
    <main className="auth" onPointerMove={trackPointer}>
      <div className="orb auth-orb-a" aria-hidden="true" />
      <div className="orb auth-orb-b" aria-hidden="true" />
      <div className="gb glass auth-card">
        <ShelfStackedLogo />
        <div className="faint">Passo {step} de 4</div>
        <div className="auth-steps" aria-hidden="true">
          <div style={{ width: `${step * 25}%` }} />
        </div>
        <h1>{heading}</h1>
        <p className="dim auth-help">{help}</p>
        {children}
        <div className="auth-note">
          Tudo fica neste computador. A sessão é gravada criptografada no cofre de senhas do
          sistema.
        </div>
      </div>
    </main>
  )
}
