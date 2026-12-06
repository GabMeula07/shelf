import { CatalogRepository } from '../../../../src/main/modules/catalog'
import { BLOCK } from '../../../../src/main/modules/playback/block-cache'
import type { CoursePeer } from '../../../../src/main/modules/catalog'

export const PEER: CoursePeer = { kind: 'chat', id: '1', accessHash: null }
export const content = Buffer.alloc(BLOCK + 5, 7)

export const fetchBlock = async (index: number): Promise<Buffer> =>
  content.subarray(index * BLOCK, (index + 1) * BLOCK)

/** Salva um curso com uma aula (mensagem 9, tamanho de `content`) e devolve o id dela. */
export function saveLesson(catalog: CatalogRepository, title = '../../a/b'): string {
  const courseId = catalog.saveImportedCourse(
    PEER,
    'Curso',
    {
      strategy: 'chronological',
      modules: [],
      materials: [],
      unassigned: [
        {
          messageId: 9,
          code: null,
          number: null,
          title,
          durationSec: 1,
          sizeBytes: content.length,
          mimeType: 'video/mp4',
          classifiedBy: 'chronological'
        }
      ]
    },
    9
  )
  return catalog.getCourseStructure(courseId).unassigned[0].id
}
