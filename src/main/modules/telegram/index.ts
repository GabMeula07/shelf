// API pública do módulo telegram (camada anticorrupção sobre o GramJS).
export type { ChatSummary, MediaHandle, TelegramGateway, TelegramMessage } from './gateway'
export { TelegramConnection } from './connection'
export { createGramjsGateway } from './gramjs-gateway'
export { secrets } from './secrets'
export { telegramErrorCode } from './errors'
