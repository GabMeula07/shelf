import { courseCover } from '../cover'

type Props = { id: string; title: string; src: string | null; large?: boolean }

/** Foto do chat, ou as iniciais do título quando não há foto. */
export function ChatAvatar({ id, title, src, large }: Props): React.JSX.Element {
  return (
    <span className={large ? 'chat-avatar chat-avatar-lg' : 'chat-avatar'} aria-hidden="true">
      {src ? <img className="chat-avatar-img" src={src} alt="" /> : courseCover(id, title).initials}
    </span>
  )
}
