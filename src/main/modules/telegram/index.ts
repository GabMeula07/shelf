// API pública do módulo telegram (camada anticorrupção sobre o GramJS).
export type {
  MediaHandle,
  PeerRef,
  TelegramChat,
  TelegramGateway,
  TelegramMessage
} from './gateway'
export { TelegramConnection } from './connection'
export { createGramjsGateway } from './gramjs-gateway'
export { telegramErrorCode } from './errors'
