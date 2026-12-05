// Provisória: a Task 13 traz o player.
export function Player(props: { lessonId: string; onBack: () => void }): React.JSX.Element {
  return (
    <main data-lesson-id={props.lessonId}>
      <h1>Player</h1>
      <p>A reprodução ainda não está disponível.</p>
      <nav>
        <button type="button" onClick={props.onBack}>
          Voltar ao curso
        </button>
      </nav>
    </main>
  )
}
