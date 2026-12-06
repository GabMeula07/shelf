// Módulo puro: só o pedido mais recente vale; resultados de pedidos anteriores são ignorados.

export type Latest = {
  /** Começa um pedido; o predicado diz se ele ainda é o mais recente. */
  begin(): () => boolean
  /** Nenhum pedido em curso vale mais. */
  invalidate(): void
}

export function latest(): Latest {
  let generation = 0
  return {
    begin() {
      const mine = ++generation
      return () => mine === generation
    },
    invalidate() {
      generation++
    }
  }
}
