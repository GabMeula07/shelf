// Módulo puro: dono de um rascunho de importação, do pedido de análise até salvar ou desistir.
import type { AppApi, ChatSummary } from '../../shared/api'
import type { ImportSummary } from '../../shared/types'

export type ImportJob = {
  /** Desiste: descarta o rascunho, agora ou quando a análise terminar. */
  cancel(): void
  /** O rascunho foi salvo: não há mais o que descartar. */
  release(): void
}

export function startImport(
  api: Pick<AppApi['import'], 'analyze' | 'discard'>,
  chat: ChatSummary,
  on: { done(summary: ImportSummary): void; failed(error: unknown): void }
): ImportJob {
  let cancelled = false
  let draftId: string | null = null
  const discard = (id: string): void => {
    // sem tela para avisar; o rascunho só vive na memória do processo principal
    api.discard(id).catch(() => {})
  }

  api.analyze(chat).then(
    (summary) => {
      if (cancelled) return discard(summary.draftId)
      draftId = summary.draftId
      on.done(summary)
    },
    (error) => {
      if (!cancelled) on.failed(error)
    }
  )

  return {
    cancel() {
      cancelled = true
      if (draftId) discard(draftId)
      draftId = null
    },
    release() {
      draftId = null
    }
  }
}
