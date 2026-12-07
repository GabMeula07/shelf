/** Credenciais da API do Telegram e a sessão logada. */
export type Secrets = { apiId: number; apiHash: string; session: string }

/** Onde as credenciais ficam guardadas. `save` lança `NO_SECRET_STORE` sem cofre do sistema. */
export type SecretStore = {
  load(): Secrets | null
  save(value: Secrets): void
  clear(): void
}

/** O que o identity precisa de uma conta no Telegram; quem a liga é a raiz de composição. */
export type Account = {
  isAuthorized(): Promise<boolean>
  sendCode(phone: string): Promise<void>
  signIn(code: string): Promise<'ok' | 'needs-password'>
  checkPassword(password: string): Promise<void>
  /** Revoga a sessão no Telegram. Pode falhar (sem rede): quem chama segue mesmo assim. */
  logOut(): Promise<void>
  /** Descarta a conexão atual: a próxima chamada conecta com as credenciais novas. */
  reset(): void
}
