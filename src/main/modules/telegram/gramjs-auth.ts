import { Api } from 'telegram'
import type { GramjsContext } from './gramjs-client'
import type { TelegramAuth } from './gateway'

// Erros que significam "sessão inválida". Qualquer outro (rede, servidor) não é logout.
const LOGGED_OUT_ERRORS = [
  'AUTH_KEY_UNREGISTERED',
  'SESSION_REVOKED',
  'USER_DEACTIVATED',
  'SESSION_EXPIRED',
  'AUTH_KEY_DUPLICATED'
]

/** `onSession` recebe a sessão assim que o login termina; se ele lançar, o login falha. */
export function gramjsAuth(ctx: GramjsContext, onSession: (s: string) => void): TelegramAuth {
  const { client, session, apiId, apiHash } = ctx
  // Login em andamento. Fica só em memória e nunca vai para log.
  let pending: { phoneNumber: string; phoneCodeHash: string } | null = null

  const signedIn = (): void => {
    pending = null
    onSession(session.save())
  }

  // Os métodos de login não esperam FLOOD_WAIT: pode levar horas e a tela precisa saber.
  return {
    // client.checkAuthorization() engole todo erro e faria "sem rede" parecer logout.
    async isAuthorized() {
      try {
        await client.invoke(new Api.updates.GetState())
        return true
      } catch (error) {
        const { code, errorMessage = '' } = error as { code?: number; errorMessage?: string }
        if (code === 401 || LOGGED_OUT_ERRORS.includes(errorMessage)) return false
        throw error
      }
    },

    async sendCode(phone) {
      const { phoneCodeHash } = await client.sendCode({ apiId, apiHash }, phone)
      pending = { phoneNumber: phone, phoneCodeHash }
    },

    async signIn(code) {
      if (!pending) throw new Error('CODE_NOT_REQUESTED')
      try {
        const result = await client.invoke(new Api.auth.SignIn({ ...pending, phoneCode: code }))
        if (result instanceof Api.auth.AuthorizationSignUpRequired) {
          throw new Error('SIGN_UP_REQUIRED')
        }
      } catch (error) {
        if ((error as { errorMessage?: string }).errorMessage === 'SESSION_PASSWORD_NEEDED') {
          return 'needs-password'
        }
        throw error
      }
      signedIn()
      return 'ok'
    },

    async checkPassword(password) {
      // O GramJS repete o pedido em laço até onError devolver true.
      let failure: Error | undefined
      try {
        await client.signInWithPassword(
          { apiId, apiHash },
          {
            password: async () => password,
            onError: async (error) => {
              failure = error
              return true
            }
          }
        )
      } catch (error) {
        throw failure ?? error
      }
      signedIn()
    },

    async logOut() {
      await client.invoke(new Api.auth.LogOut())
    }
  }
}
