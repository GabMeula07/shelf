import { Api, helpers } from 'telegram'
import type { GramjsContext } from './gramjs-client'
import type { PeerRef, TelegramChat, TelegramMessage, TelegramReader } from './gateway'
import { resumeOnFloodWait, withFloodWait } from './retry'

// O StringSession não guarda entidades entre reinícios: o peer sai sempre do PeerRef.
export function toInputPeer(peer: PeerRef): Api.TypeInputPeer {
  if (peer.kind === 'chat') {
    return new Api.InputPeerChat({ chatId: helpers.returnBigInt(peer.id) })
  }
  if (peer.accessHash === null) throw new Error('MISSING_ACCESS_HASH')
  return new Api.InputPeerChannel({
    channelId: helpers.returnBigInt(peer.id),
    accessHash: helpers.returnBigInt(peer.accessHash)
  })
}

function toTelegramChat(entity: unknown): TelegramChat | null {
  if (entity instanceof Api.Channel) {
    if (entity.left || !entity.accessHash) return null
    return {
      peer: { kind: 'channel', id: String(entity.id), accessHash: String(entity.accessHash) },
      title: entity.title,
      kind: entity.megagroup ? 'group' : 'channel'
    }
  }
  // Grupos migrados viraram supergrupos, que aparecem como Channel.
  if (entity instanceof Api.Chat && !entity.left && !entity.migratedTo) {
    return {
      peer: { kind: 'chat', id: String(entity.id), accessHash: null },
      title: entity.title,
      kind: 'group'
    }
  }
  return null
}

export function documentOf(message: Api.Message | undefined): Api.Document | null {
  const media = message?.media
  if (!(media instanceof Api.MessageMediaDocument)) return null
  return media.document instanceof Api.Document ? media.document : null
}

function toTelegramMessage(message: Api.Message): TelegramMessage {
  const doc = documentOf(message)
  let media: TelegramMessage['media'] = null
  if (doc) {
    const video = doc.attributes.find((a) => a instanceof Api.DocumentAttributeVideo)
    const file = doc.attributes.find((a) => a instanceof Api.DocumentAttributeFilename)
    media = {
      kind: video ? 'video' : 'document',
      fileName: file?.fileName ?? null,
      mimeType: doc.mimeType,
      sizeBytes: doc.size.toJSNumber(),
      durationSec: video ? Math.round(video.duration) : null
    }
  }
  return { id: message.id, date: message.date, text: message.message ?? '', media }
}

export function gramjsReader(ctx: GramjsContext): TelegramReader {
  const { client, onFloodWait } = ctx
  return {
    async listChats() {
      const dialogs = await withFloodWait(() => client.getDialogs({}), undefined, onFloodWait)
      return dialogs.flatMap((dialog) => toTelegramChat(dialog.entity) ?? [])
    },

    async chatPhoto(peer) {
      try {
        const entity = await client.getEntity(toInputPeer(peer))
        const photo = await withFloodWait(
          () => client.downloadProfilePhoto(entity, { isBig: false }),
          undefined,
          onFloodWait
        )
        return Buffer.isBuffer(photo) && photo.length > 0 ? photo : null
      } catch {
        // a photo is decoration: never fail the caller for it
        return null
      }
    },

    async *iterHistory(peer, onProgress, onHistoryWait = onFloodWait) {
      const inputPeer = toInputPeer(peer)
      const history = resumeOnFloodWait<Api.Message>(
        (afterId) => client.iterMessages(inputPeer, { reverse: true, offsetId: afterId }),
        undefined,
        onHistoryWait
      )
      let fetched = 0
      for await (const message of history) {
        // Mensagens de serviço (entrada de membro, fixação etc.) ficam de fora.
        if (!(message instanceof Api.Message)) continue
        onProgress(++fetched)
        yield toTelegramMessage(message)
      }
    }
  }
}
