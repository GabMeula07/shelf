export function FloodNotice({ seconds }: { seconds: number | null }): React.JSX.Element | null {
  if (seconds === null) return null
  return <p role="status">O Telegram pediu uma pausa: aguardando o Telegram… ({seconds} s)</p>
}
