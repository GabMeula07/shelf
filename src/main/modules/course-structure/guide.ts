import type { RawMessage } from '../../../shared/types'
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

const countLessonTags = (text: string): number => text.match(/#F\d+/g)?.length ?? 0

const hasHeading = (text: string): boolean => /^\s*=/m.test(text)

const isOnlyHeadingsAndTags = (text: string): boolean =>
  text.split(/\r?\n/).every((line) => /^\s*(=.*|(#\S+(\s+|$))*)$/.test(line))

const establishesGuide = ({ text }: RawMessage): boolean =>
  countLessonTags(text) >= MIN_LESSON_TAGS && hasHeading(text)

const continuesGuide = ({ text }: RawMessage): boolean =>
  countLessonTags(text) >= 1 && (hasHeading(text) || isOnlyHeadingsAndTags(text))

export function findGuideMessages(msgs: RawMessage[]): RawMessage[] {
  const texts = msgs.filter((msg) => !msg.media).sort((a, b) => a.id - b.id)
  const first = texts.findIndex(establishesGuide)
  if (first === -1) return []
  return [texts[first], ...texts.slice(first + 1).filter(continuesGuide)]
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
