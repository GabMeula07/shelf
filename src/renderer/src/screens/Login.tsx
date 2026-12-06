import { useState, type FormEvent } from 'react'
import { AuthLayout } from '../components/AuthLayout'
import { ErrorBox } from '../ErrorBox'
import { describeError, normalizePhone } from '../errors/messages'
import { useRefocus, useRequest } from '../useRequest'

type Step = 'phone' | 'code' | 'password'

type Props = { onDone: () => void; onSetup: () => void }

const FIELDS = {
  phone: {
    step: 2,
    heading: 'Entre com seu telefone',
    help: 'Use o formato internacional. O Telegram vai enviar um código.',
    label: 'Telefone',
    type: 'tel',
    placeholder: '+55 11 90000-0000',
    submit: 'Enviar código'
  },
  code: {
    step: 3,
    heading: 'Digite o código',
    help: 'Veja a mensagem que chegou no seu Telegram.',
    label: 'Código de verificação',
    type: 'text',
    placeholder: '00000',
    submit: 'Entrar'
  },
  password: {
    step: 4,
    heading: 'Senha de duas etapas',
    help: 'Só aparece se a sua conta tiver verificação em duas etapas.',
    label: 'Senha',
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
  const input = useRefocus(request)
  const field = FIELDS[step]

  function goTo(next: Step): void {
    setSecret('')
    setStep(next)
  }

  function restart(): void {
    request.clear()
    goTo('phone')
  }

  // Sem cofre, o processo principal descarta o login: volta-se ao telefone,
  // e "tentar de novo" pede outro código.
  async function finishing<T>(attempt: Promise<T>): Promise<T> {
    try {
      return await attempt
    } catch (error) {
      if (error instanceof Error && error.message === 'NO_SECRET_STORE') goTo('phone')
      throw error
    }
  }

  function submit(event: FormEvent): void {
    event.preventDefault()
    if (step === 'phone') {
      const number = normalizePhone(phone)
      setInvalidPhone(!number)
      request.clear()
      if (!number) return
      void request.run(async () => {
        await window.api.auth.sendCode(number)
        goTo('code')
      })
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
    <AuthLayout step={field.step} heading={field.heading} help={field.help}>
      <form id="login" onSubmit={submit}>
        <label className="field" key={step}>
          {field.label}
          <input
            ref={input}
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
        <button type="submit" className="btn-primary" disabled={request.busy}>
          {request.busy ? 'Aguarde…' : field.submit}
        </button>
      </form>

      {invalidPhone && step === 'phone' && (
        <div className="error" role="alert">
          <p>{describeError('PHONE_NUMBER_INVALID').message}</p>
        </div>
      )}
      <ErrorBox request={request} formId="login" onRestart={restart} onSetup={onSetup} />

      <div className="auth-links">
        {step !== 'phone' && (
          <button type="button" className="auth-link" disabled={request.busy} onClick={restart}>
            Trocar número
          </button>
        )}
        <button type="button" className="auth-link" disabled={request.busy} onClick={onSetup}>
          Alterar credenciais
        </button>
      </div>
    </AuthLayout>
  )
}
