// Provisória: as Tasks 12 e 13 trazem a biblioteca e o player.
export function Library({ onImport }: { onImport: () => void }): React.JSX.Element {
  return (
    <main>
      <h1>Biblioteca</h1>
      <p>Nenhum curso ainda.</p>
      <button type="button" onClick={onImport}>
        Importar curso
      </button>
    </main>
  )
}
