import { Api, helpers } from 'telegram'
import type { PeerRef } from '../../../shared/types'
import { receivedAt, type GramjsContext } from './gramjs-client'
import type { MediaHandle, TelegramFiles } from './gateway'
import { documentOf, toInputPeer } from './gramjs-reader'
import { withFileRefRetry, withFloodWait } from './retry'

const BLOCK_BYTES = 1024 * 1024

export function gramjsFiles(ctx: GramjsContext): TelegramFiles {
  const { client, onFloodWait } = ctx

  async function fetchDocument(peer: PeerRef, messageId: number): Promise<Api.Document> {
    const [message] = await client.getMessages(toInputPeer(peer), { ids: [messageId] })
    const doc = documentOf(message)
    if (!doc) throw new Error('NO_MEDIA')
    return doc
  }

  return {
    async openMedia(peer, messageId): Promise<MediaHandle> {
      let doc = await withFloodWait(() => fetchDocument(peer, messageId), undefined, onFloodWait)
      const sizeBytes = doc.size.toJSNumber()
      // O sender (conexão própria, mesmo no DC da conta) que traz os blocos.
      let downloads: unknown

      async function download(index: number): Promise<Buffer> {
        downloads = await client.getSender(doc.dcId)
        const blocks = client.iterDownload({
          file: new Api.InputDocumentFileLocation({
            id: doc.id,
            accessHash: doc.accessHash,
            fileReference: doc.fileReference,
            thumbSize: ''
          }),
          offset: helpers.returnBigInt(index * BLOCK_BYTES),
          // O GramJS limita cada pedido a 512 KiB e junta os pedaços até chunkSize.
          requestSize: BLOCK_BYTES,
          limit: 1,
          dcId: doc.dcId,
          fileSize: doc.size
        })
        for await (const block of blocks) {
          // Um bloco curto corromperia o cache sem ninguém perceber.
          if (block.length !== Math.min(BLOCK_BYTES, sizeBytes - index * BLOCK_BYTES)) break
          return block
        }
        throw new Error('INCOMPLETE_BLOCK')
      }

      return {
        sizeBytes,
        mimeType: doc.mimeType,
        lastReceivedAt: () => receivedAt(downloads),
        async fetchBlock(index) {
          if (!Number.isInteger(index) || index < 0 || index * BLOCK_BYTES >= sizeBytes) {
            throw new RangeError(`block ${index} out of range`)
          }
          return withFloodWait(
            () =>
              withFileRefRetry(
                () => download(index),
                async () => {
                  doc = await fetchDocument(peer, messageId)
                }
              ),
            undefined,
            onFloodWait
          )
        }
      }
    }
  }
}
