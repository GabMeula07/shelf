import { useEffect, useRef, useState } from 'react'
import { courseCover } from '../cover'

type Props = {
  id: string
  title: string
  /** Foto já conhecida; sem ela, `lazyChatId` pede a foto quando o avatar aparece na tela. */
  src?: string | null
  lazyChatId?: string
  large?: boolean
}

// Uma busca por vez: a lista pode ter centenas de chats e o Telegram limita o ritmo.
let queue: Promise<unknown> = Promise.resolve()
const fetchPhoto = (chatId: string): Promise<string | null> => {
  const result = queue.then(() => window.api.chats.photo(chatId)).catch(() => null)
  queue = result
  return result
}

/** Foto do chat, ou as iniciais do título quando não há foto. */
export function ChatAvatar({ id, title, src = null, lazyChatId, large }: Props): React.JSX.Element {
  const [loaded, setLoaded] = useState<string | null>(null)
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const node = ref.current
    if (!lazyChatId || !node || src) return
    let current = true
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      void fetchPhoto(lazyChatId).then((photo) => {
        if (current && photo) setLoaded(photo)
      })
    })
    observer.observe(node)
    return () => {
      current = false
      observer.disconnect()
    }
  }, [lazyChatId, src])

  const shown = src ?? loaded
  return (
    <span
      ref={ref}
      className={large ? 'chat-avatar chat-avatar-lg' : 'chat-avatar'}
      aria-hidden="true"
    >
      {shown ? (
        <img className="chat-avatar-img" src={shown} alt="" />
      ) : (
        courseCover(id, title).initials
      )}
    </span>
  )
}
