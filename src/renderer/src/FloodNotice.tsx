type Props = {
  /** Pausa informada pelo Telegram; tem precedência sobre `stalled`. */
  seconds: number | null
  /** O progresso parou sem aviso. */
  stalled?: boolean
}

export function FloodNotice({ seconds, stalled }: Props): React.JSX.Element | null {
  if (seconds !== null) {
    return (
      <p role="status" className="amber">
        O Telegram pediu uma pausa: aguardando o Telegram… ({seconds} s)
      </p>
    )
  }
  return stalled ? (
    <p role="status" className="amber">
      aguardando o Telegram…
    </p>
  ) : null
}
