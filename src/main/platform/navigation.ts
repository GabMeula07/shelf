// Sem importar o Electron, para poder ser testado.
function parse(url: string): URL | null {
  try {
    return new URL(url)
  } catch {
    return null
  }
}

/** Só `https:` sai do app para o navegador do sistema. */
export function isExternalUrlAllowed(url: string): boolean {
  return parse(url)?.protocol === 'https:'
}

/** `url` continua dentro do app carregado em `appUrl` (servidor de desenvolvimento ou arquivo). */
export function isAppUrl(url: string, appUrl: string): boolean {
  const target = parse(url)
  const app = parse(appUrl)
  if (!target || !app || target.protocol !== app.protocol || target.host !== app.host) return false
  // Em file: não existe origem: só a própria página vale.
  return app.protocol !== 'file:' || target.pathname === app.pathname
}
