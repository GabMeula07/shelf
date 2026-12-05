import { useState, type FormEvent } from 'react'
import { ErrorBox } from '../ErrorBox'
import { describeError, normalizePhone } from '../errors/messages'
import { useRequest } from '../useRequest'

type Step = 'phone' | 'code' | 'password'

type Props = { onDone: () => void; onSetup: () => void }

const FIELDS = {
  phone: {
    label: 'Telefone (formato internacional)',
    type: 'tel',
    placeholder: '+55 11 91234-5678',
    submit: 'Enviar código'
  },
  code: {
    label: 'Código enviado pelo Telegram',
    type: 'text',
    placeholder: '',
    submit: 'Entrar'
  },
  password: {
    label: 'Senha da verificação em duas etapas',
    type: 'password',
    placeholder: '',
    submit: 'Confirmar'
  }
} as const

export function Login({ onDone, onSetup }: Props): React.JSX.Element {
  const [step, setStep] = useState<Step>('phone')
  const [phone, setPhone] = useState('')
  const [secret, setSecret] = useState('') // código ou senha: nunca é guardado
  const [invalidPhone, setInvalidPhone] = useState(false)
  const request = useRequest()
  const field = FIELDS[step]

  function goTo(next: Step): void {
    setSecret('')
    setStep(next)
  }

  function restart(): void {
    request.clear()
    goTo('phone')
  }

  // O gateway descarta o login pendente quando não consegue salvar a sessão:
  // repetir o mesmo código falharia. Volta-se ao telefone, e "tentar de novo" pede outro.
  async function finishing<T>(attempt: Promise<T>): Promise<T> {
    try {
      return await attempt
    } catch (error) {
      if (error instanceof Error && error.message === 'NO_SECRET_STORE') goTo('phone')
      throw error
    }
  }

  function sendCode(): void {
    const number = normalizePhone(phone)
    setInvalidPhone(!number)
    request.clear()
    if (!number) return
    void request.run(async () => {
      await window.api.auth.sendCode(number)
      goTo('code')
    })
  }

  function submit(event: FormEvent): void {
    event.preventDefault()
    if (step === 'phone') {
      sendCode()
    } else if (step === 'code') {
      void request.run(async () => {
        const result = await finishing(window.api.auth.signIn(secret.trim()))
        if (result === 'ok') onDone()
        else goTo('password')
      })
    } else {
      void request.run(async () => {
        await finishing(window.api.auth.checkPassword(secret))
        onDone()
      })
    }
  }

  return (
    <main>
      <h1>Entrar no Telegram</h1>
      <form onSubmit={submit}>
        <label key={step}>
          {field.label}
          <input
            type={field.type}
            placeholder={field.placeholder}
            inputMode={step === 'code' ? 'numeric' : undefined}
            autoComplete="off"
            required
            autoFocus
            disabled={request.busy}
            value={step === 'phone' ? phone : secret}
            onChange={(e) => (step === 'phone' ? setPhone : setSecret)(e.target.value)}
          />
        </label>
        <button type="submit" disabled={request.busy}>
          {request.busy ? 'Aguarde…' : field.submit}
        </button>
      </form>

      {invalidPhone && step === 'phone' && (
        <div className="error" role="alert">
          <p>{describeError('PHONE_NUMBER_INVALID').message}</p>
        </div>
      )}
      <ErrorBox
        request={request}
        onRestart={restart}
        onSetup={onSetup}
        onRetry={step === 'phone' ? sendCode : undefined}
      />

      <nav>
        {step !== 'phone' && (
          <button type="button" disabled={request.busy} onClick={restart}>
            Trocar número
          </button>
        )}
        <button type="button" disabled={request.busy} onClick={onSetup}>
          Alterar credenciais
        </button>
      </nav>
    </main>
  )
}
