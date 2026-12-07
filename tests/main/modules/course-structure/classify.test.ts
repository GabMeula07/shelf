import { describe, expect, it } from 'vitest'
import { classify } from '../../../../src/main/modules/course-structure/classify'
import type { DraftNode, RawMessage } from '../../../../src/main/modules/course-structure/types'
import {
  CAP_F001,
  CAP_F058,
  CAP_BONUS_F002,
  GUIDE_EXEMPLO,
  textMsg,
  video
} from '../../../fixtures/messages'

const child = (nodes: DraftNode[], title: string): DraftNode => {
  const found = nodes.find((n) => n.title === title)
  if (!found) throw new Error(`node not found: ${title}`)
  return found
}

const document = (id: number, text: string, fileName: string | null): RawMessage => ({
  id,
  date: id,
  text,
  media: {
    kind: 'document',
    fileName,
    mimeType: 'application/octet-stream',
    sizeBytes: 500,
    durationSec: null
  }
})

describe('classify', () => {
  it('uses the guide and fits lessons it omits by caption path', () => {
    const course = classify([textMsg(1, GUIDE_EXEMPLO), video(10, CAP_F001), video(11, CAP_F058)])
    expect(course.strategy).toBe('guide')
    expect(course.modules.map((m) => m.number)).toEqual(['01', '02', null])
    expect(course.modules[0].kind).toBe('module')
    expect(course.modules[0].lessons).toEqual([
      {
        messageId: 10,
        code: 'F001',
        number: '1.1',
        title: 'Apresentação',
        durationSec: 60,
        sizeBytes: 1000,
        mimeType: 'video/mp4',
        classifiedBy: 'guide'
      }
    ])
    const extra = child(course.modules, 'Cursos Adicionais')
    expect(extra.children).toHaveLength(1)
    const libs = child(extra.children, 'Como usar bibliotecas e ferramentas')
    expect(libs.children).toHaveLength(1)
    const created = child(libs.children[0].children, 'Utilizando as bibliotecas pagas')
    expect(created).toMatchObject({ kind: 'section', number: '4' })
    expect(created.lessons).toMatchObject([{ code: 'F058', classifiedBy: 'caption' }])
    expect(course.unassigned).toEqual([])
  })

  it('builds the tree from captions when there is no guide', () => {
    const course = classify([video(10, CAP_BONUS_F002)])
    expect(course.strategy).toBe('captions')
    expect(course.modules).toMatchObject([
      {
        kind: 'module',
        number: '01',
        title: 'Bônus Iniciantes',
        children: [
          {
            kind: 'section',
            number: '01',
            title: 'Subindo de nível',
            lessons: [{ title: 'Aula 01', classifiedBy: 'caption' }]
          }
        ]
      }
    ])
  })

  it('orders caption-created nodes by number, after guide nodes', () => {
    const course = classify([
      textMsg(1, '= 05 Guia\n#F001 #F002 #F003'),
      video(10, '#F010 B\n10 Dez'),
      video(11, '#F011 A\n02 Dois')
    ])
    expect(course.modules.map((m) => m.number)).toEqual(['05', '02', '10'])
  })

  it('falls back to chronological order', () => {
    const course = classify([video(5, 'b'), video(3, 'a')])
    expect(course.strategy).toBe('chronological')
    expect(course.modules).toMatchObject([{ kind: 'module', number: null, title: 'Aulas' }])
    expect(course.modules[0].lessons.map((l) => l.messageId)).toEqual([3, 5])
    expect(course.modules[0].lessons[0].classifiedBy).toBe('chronological')
  })

  it('orders lessons by code', () => {
    const course = classify([
      textMsg(1, '= 01 Modulo\n#F002 #F001 #F003'),
      video(20, '#F001 Primeira'),
      video(10, '#F002 Segunda')
    ])
    expect(course.modules[0].lessons.map((l) => l.code)).toEqual(['F001', 'F002'])
  })

  it('orders lessons without code by number parts, then id', () => {
    const course = classify([
      video(1, 'Sem número\n01 M'),
      video(2, 'x\n01 M'),
      video(3, '#F009 Com código\n01 M')
    ])
    expect(course.modules[0].lessons.map((l) => l.messageId)).toEqual([3, 1, 2])
  })

  it('leaves lessons without a place unassigned', () => {
    const course = classify([textMsg(1, GUIDE_EXEMPLO), video(9, 'Aula extra')])
    expect(course.unassigned).toMatchObject([{ messageId: 9, title: 'Aula extra' }])
  })

  it('treats non-video documents as materials', () => {
    const fileName = 'Material Exemplo.zip.001'
    const course = classify([document(7, `#Doc001\n\n${fileName}`, fileName)])
    expect(course.materials).toEqual([{ messageId: 7, code: 'Doc001', fileName, sizeBytes: 500 }])
    expect(course.modules.flatMap((m) => m.lessons)).toEqual([])
    expect(course.unassigned).toEqual([])
  })

  it('treats a video/* document as a lesson and falls back for its title', () => {
    const asVideo = (id: number, fileName: string | null): RawMessage => {
      const msg = document(id, '', fileName)
      return { ...msg, media: { ...msg.media!, mimeType: 'video/x-matroska' } }
    }
    const course = classify([asVideo(1, 'intro.mkv'), asVideo(2, null)])
    expect(course.modules[0].lessons.map((l) => l.title)).toEqual(['intro.mkv', 'Aula 2'])
    expect(course.modules[0].lessons[0].durationSec).toBe(0)
    expect(course.materials).toEqual([])
  })

  it('returns no modules for a channel without lessons', () => {
    expect(classify([textMsg(1, 'oi')]).modules).toEqual([])
  })

  it('places a caption that is only a code and falls back for its title', () => {
    const course = classify([
      textMsg(1, '= 01 Modulo\n#F001 #F002 #F003'),
      video(2, '#F002'),
      document(3, '', null)
    ])
    expect(course.modules[0].lessons).toMatchObject([
      { code: 'F002', title: 'Aula 2', classifiedBy: 'guide' }
    ])
  })

  it('orders uncoded lessons by number rather than message id', () => {
    const course = classify([video(1, '2.1 - B\n01 M'), video(2, '1.1 - A\n01 M')])
    expect(course.modules[0].lessons.map((l) => l.title)).toEqual(['A', 'B'])
  })

  describe('extras', () => {
    it('sets aside uncoded videos after the last guide lesson as extras', () => {
      const course = classify([
        textMsg(1, GUIDE_EXEMPLO),
        video(10, CAP_F001),
        video(11, CAP_F058),
        video(20, 'Black Friday 11.11 Liberada\n= Plataforma organizada')
      ])
      expect(course.extras.map((l) => l.messageId)).toEqual([20])
      expect(JSON.stringify(course.modules)).not.toContain('Plataforma organizada')
      expect(course.unassigned).toEqual([])
    })

    it('keeps an uncoded video before the last guide lesson', () => {
      const course = classify([textMsg(1, GUIDE_EXEMPLO), video(5, 'solta'), video(10, CAP_F001)])
      expect(course.extras).toEqual([])
      expect(course.unassigned.map((l) => l.messageId)).toEqual([5])
    })

    it('has no extras without a guide', () => {
      expect(classify([video(10, CAP_F001), video(20, 'promo')]).extras).toEqual([])
    })

    it('has no extras when the guide lists none of the videos', () => {
      const course = classify([textMsg(1, GUIDE_EXEMPLO), video(20, 'promo')])
      expect(course.extras).toEqual([])
      expect(course.unassigned.map((l) => l.messageId)).toEqual([20])
    })
  })
})
