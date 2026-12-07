/**
 * Carregando com a marca: os três livros e a prateleira. Os livros entram em sequência
 * e a prateleira fica parada. Só aparece depois de 300 ms (ver loader.css), então
 * carregamentos rápidos não piscam.
 */
export function ShelfLoader({
  label = 'Carregando…',
  size = 'md'
}: {
  label?: string
  size?: 'sm' | 'md'
}): React.JSX.Element {
  return (
    <div className={`shelf-loader shelf-loader-${size}`} role="status">
      <svg viewBox="24 30 208 196" aria-hidden="true" className="shelf-loader-mark">
        <path
          fill="currentColor"
          d="M 34 194 L 222 194 A 6 6 0 0 1 228 200 L 228 214 A 6 6 0 0 1 222 220 L 34 220 A 6 6 0 0 1 28 214 L 28 200 A 6 6 0 0 1 34 194 Z"
        />
        <path
          className="book book-1"
          fill="currentColor"
          d="M 43 62 L 69 62 A 5 5 0 0 1 74 67 L 74 171 A 5 5 0 0 1 69 176 L 43 176 A 5 5 0 0 1 38 171 L 38 67 A 5 5 0 0 1 43 62 Z"
        />
        <path
          className="book book-2"
          fill="currentColor"
          d="M 97 36 L 123 36 A 5 5 0 0 1 128 41 L 128 171 A 5 5 0 0 1 123 176 L 97 176 A 5 5 0 0 1 92 171 L 92 41 A 5 5 0 0 1 97 36 Z"
        />
        <path
          className="book book-3"
          fill="currentColor"
          d="M 151.10 46.27 L 176.22 39.54 A 5.0 5.0 0 0 1 182.34 43.08 L 214.43 162.85 A 5.0 5.0 0 0 1 210.90 168.98 L 185.78 175.71 A 5.0 5.0 0 0 1 179.66 172.17 L 147.57 52.40 A 5.0 5.0 0 0 1 151.10 46.27 Z"
        />
      </svg>
      <span className="shelf-loader-label dim">{label}</span>
    </div>
  )
}
