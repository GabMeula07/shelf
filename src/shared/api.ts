import type { ChatSummary, CourseCard, CourseTree, ImportSummary, LessonPlayback } from './types'

export type { ChatSummary }

export type AuthStatus = 'needs-credentials' | 'needs-login' | 'ready'

/** Toda promessa rejeitada traz um `Error` cujo `message` é um código (ex.: `NO_VIDEOS`). */
export interface AppApi {
  auth: {
    status(): Promise<AuthStatus>
    setCredentials(apiId: number, apiHash: string): Promise<void>
    sendCode(phone: string): Promise<void>
    signIn(code: string): Promise<'ok' | 'needs-password'>
    checkPassword(password: string): Promise<void>
  }
  chats: {
    list(): Promise<ChatSummary[]>
    /** Foto do chat como `data:` URL, ou null (sem foto ou falha). */
    photo(chatId: string): Promise<string | null>
  }
  import: {
    analyze(chat: ChatSummary): Promise<ImportSummary>
    /**
     * Interrompe a análise em curso (que rejeita com `CANCELLED`) e descarta o rascunho que
     * houver. Sem nada em curso, não faz nada. Começar outra análise faz o mesmo.
     */
    cancel(): Promise<void>
    /** Com `includeExtras`, os vídeos fora do curso entram como aulas sem módulo. */
    save(draftId: string, options?: { includeExtras: boolean }): Promise<string>
    onProgress(cb: (fetched: number) => void): () => void
    /** O Telegram pediu uma pausa de `seconds` segundos; a operação segue depois dela. */
    onFloodWait(cb: (seconds: number) => void): () => void
  }
  library: { list(): Promise<CourseCard[]>; course(id: string): Promise<CourseTree> }
  player: {
    open(lessonId: string): Promise<LessonPlayback & { url: string }>
    saveProgress(
      lessonId: string,
      positionSec: number,
      durationSec: number
    ): Promise<{ completed: boolean }>
    setCompleted(lessonId: string, completed: boolean): Promise<void>
    setSpeed(courseId: string, speed: number): Promise<void>
    openExternally(lessonId: string): Promise<void>
  }
}
