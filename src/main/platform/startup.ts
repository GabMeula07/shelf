// Sem importar o Electron: a janela, o diálogo e a saída chegam de fora.

/** Texto fixo: o erro original pode trazer caminhos ou dados que não cabem num diálogo. */
export const STARTUP_FAILED = {
  title: 'Não foi possível abrir o Cursos do Telegram',
  message:
    'O aplicativo não conseguiu preparar a biblioteca e vai fechar. ' +
    'Verifique se há espaço livre em disco e tente abrir de novo.'
}

type StartupUi = {
  openWindow(): void
  showError(title: string, message: string): void
  quit(): void
}

/**
 * Sem os serviços não há o que mostrar: em vez de ficar aberto sem janela (e segurando
 * a trava de instância única), avisa e sai.
 */
export async function startOrQuit(start: () => Promise<void>, ui: StartupUi): Promise<void> {
  try {
    await start()
  } catch (error) {
    console.error('Falha ao iniciar os serviços:', error)
    try {
      ui.showError(STARTUP_FAILED.title, STARTUP_FAILED.message)
    } catch {
      // sem diálogo (sem tela, por exemplo), sai do mesmo jeito
    }
    ui.quit()
    return
  }
  ui.openWindow()
}
