/**
 * Devolve o foco a um botão só depois que a tecla que encerrou a edição (Enter ou Escape)
 * é solta: focar antes pode entregar o `keypress` do Enter ao botão e reabrir a edição.
 */
export function restoreFocusAfterKey(key: string, target: () => HTMLElement | null): void {
  const cleanup = (): void => {
    window.removeEventListener('keyup', onUp, true)
    window.removeEventListener('blur', cleanup)
  }
  const onUp = (event: KeyboardEvent): void => {
    if (event.key !== key) return
    cleanup()
    setTimeout(() => {
      if (document.activeElement === document.body || document.activeElement === null) {
        target()?.focus()
      }
    }, 0)
  }
  window.addEventListener('keyup', onUp, true)
  window.addEventListener('blur', cleanup, { once: true })
}
