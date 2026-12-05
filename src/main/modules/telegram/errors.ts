/** Erros do GramJS que o módulo traduz para códigos da app; `null` deixa o mapeamento genérico decidir. */
export function telegramErrorCode(error: unknown): string | null {
  // O FloodWaitError do GramJS traz "FLOOD".
  return (error as { errorMessage?: unknown } | null | undefined)?.errorMessage === 'FLOOD'
    ? 'FLOOD_WAIT'
    : null
}
