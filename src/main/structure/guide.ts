import type { RawMessage } from '../../shared/types'
import { splitNumber } from './normalize'

export type GuideNode = {
  level: number
  number: string | null
  title: string
  lessonCodes: string[]
  children: GuideNode[]
}

export type GuideTree = { roots: GuideNode[]; materialCodes: string[] }

const MIN_LESSON_TAGS = 3

function isGuide({ media, text }: RawMessage): boolean {
  if (media) return false
  return (text.match(/#F\d+/g)?.length ?? 0) >= MIN_LESSON_TAGS && /^\s*=/m.test(text)
}

export function findGuideMessages(msgs: RawMessage[]): RawMessage[] {
  return msgs.filter(isGuide).sort((a, b) => a.id - b.id)
}

export function parseGuide(texts: string[]): GuideTree {
  const roots: GuideNode[] = []
  const materialCodes: string[] = []
  const open: GuideNode[] = []

  for (const raw of texts.join('\n').split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, ' ').trim()
    const heading = line.match(/^(=+)\s*(.*)$/)
    if (heading) {
      const level = heading[1].length
      const node = { level, ...splitNumber(heading[2]), lessonCodes: [], children: [] }
      while (open.length && open[open.length - 1].level >= level) open.pop()
      const siblings = open.length ? open[open.length - 1].children : roots
      siblings.push(node)
      open.push(node)
      continue
    }
    for (const [, code] of line.matchAll(/#(F\d+)/g)) open.at(-1)?.lessonCodes.push(code)
    for (const [, code] of line.matchAll(/#(Doc\d+)/g)) materialCodes.push(code)
  }

  return { roots, materialCodes }
}
