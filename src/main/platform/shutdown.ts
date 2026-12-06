// Sem importar o Electron: o evento e a saída chegam de fora.

type QuitEvent = { preventDefault(): void }

/**
 * O Electron não espera listeners assíncronos do `will-quit`. Este segura a primeira saída,
 * roda a limpeza uma vez e só então sai de novo; a segunda saída passa direto.
 */
export function quitAfter(
  cleanup: () => Promise<void>,
  quit: () => void
): (event: QuitEvent) => void {
  let state: 'idle' | 'cleaning' | 'done' = 'idle'
  return (event) => {
    if (state === 'done') return
    event.preventDefault()
    if (state === 'cleaning') return
    state = 'cleaning'
    cleanup()
      .catch((error) => console.error('Falha ao encerrar os serviços:', error))
      .finally(() => {
        state = 'done'
        quit()
      })
  }
}
