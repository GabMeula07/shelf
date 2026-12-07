import type {
  ClassifiedBy,
  ClassifiedCourse,
  DraftLesson,
  DraftMaterial,
  DraftNode,
  PathSegment,
  RawMessage
} from './types'
import { parseCaption } from './caption'
import { findGuideMessages, parseGuide, type GuideNode } from './guide'
import { sameNode } from './normalize'

type Media = NonNullable<RawMessage['media']>
type MediaMessage = RawMessage & { media: Media }
type Entry = { lesson: DraftLesson; path: PathSegment[] }

const hasMedia = (msg: RawMessage): msg is MediaMessage => msg.media !== null

const isLesson = ({ media }: MediaMessage): boolean =>
  media.kind === 'video' || media.mimeType.startsWith('video/')

function toEntry({ id, text, media }: MediaMessage): Entry {
  const { code, number, title, path } = parseCaption(text)
  const lesson: DraftLesson = {
    messageId: id,
    code,
    number,
    title: title || media.fileName || `Aula ${id}`,
    durationSec: media.durationSec ?? 0,
    sizeBytes: media.sizeBytes,
    mimeType: media.mimeType,
    // stays so for lessons that end up unassigned or in the chronological module
    classifiedBy: 'chronological'
  }
  return { lesson, path }
}

function toMaterial({ id, text, media }: MediaMessage): DraftMaterial {
  return {
    messageId: id,
    code: text.match(/#(Doc\d+)/)?.[1] ?? null,
    fileName: media.fileName ?? `Arquivo ${id}`,
    sizeBytes: media.sizeBytes
  }
}

const createNode = (depth: number, number: string | null, title: string): DraftNode => ({
  kind: depth === 0 ? 'module' : 'section',
  number,
  title,
  children: [],
  lessons: []
})

function fromGuide(
  nodes: GuideNode[],
  depth: number,
  byCode: Map<string, DraftNode>,
  guideNodes: Set<DraftNode>
): DraftNode[] {
  return nodes.map((source) => {
    const node = createNode(depth, source.number, source.title)
    guideNodes.add(node)
    for (const code of source.lessonCodes) if (!byCode.has(code)) byCode.set(code, node)
    node.children = fromGuide(source.children, depth + 1, byCode, guideNodes)
    return node
  })
}

function descend(roots: DraftNode[], path: PathSegment[]): DraftNode {
  let siblings = roots
  let node!: DraftNode
  path.forEach((segment, depth) => {
    let next = siblings.find((candidate) => sameNode(candidate, segment))
    if (!next) {
      next = createNode(depth, segment.number, segment.title)
      siblings.push(next)
    }
    node = next
    siblings = next.children
  })
  return node
}

// numeric, part by part ("2" < "2.1" < "10"); missing numbers go last
function compareNumbers(a: string | null, b: string | null): number {
  if (a === null || b === null) return Number(a === null) - Number(b === null)
  const left = a.split('.').map(Number)
  const right = b.split('.').map(Number)
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    if (left[i] !== right[i]) return left[i] - right[i]
  }
  return left.length - right.length
}

const codeNumber = ({ code }: DraftLesson): string | null => code?.replace(/\D/g, '') ?? null

const compareLessons = (a: DraftLesson, b: DraftLesson): number =>
  compareNumbers(codeNumber(a), codeNumber(b)) ||
  (a.code === null && b.code === null ? compareNumbers(a.number, b.number) : 0) ||
  a.messageId - b.messageId

// guide nodes keep the guide order; the ones created from captions follow, by number
function sortTree(nodes: DraftNode[], guideNodes: Set<DraftNode>): DraftNode[] {
  for (const node of nodes) {
    node.lessons.sort(compareLessons)
    node.children = sortTree(node.children, guideNodes)
  }
  const created = nodes
    .filter((node) => !guideNodes.has(node))
    .sort((a, b) => compareNumbers(a.number, b.number))
  return [...nodes.filter((node) => guideNodes.has(node)), ...created]
}

export function classify(msgs: RawMessage[]): ClassifiedCourse {
  const media = msgs.filter(hasMedia).sort((a, b) => a.id - b.id)
  const entries = media.filter(isLesson).map(toEntry)
  const materials = media.filter((msg) => !isLesson(msg)).map(toMaterial)
  const guide = findGuideMessages(msgs)

  if (!guide.length && !entries.some((entry) => entry.path.length)) {
    const all = createNode(0, null, 'Aulas')
    all.lessons = entries.map((entry) => entry.lesson)
    const modules = all.lessons.length ? [all] : []
    return { strategy: 'chronological', modules, unassigned: [], extras: [], materials }
  }

  const byCode = new Map<string, DraftNode>()
  const guideNodes = new Set<DraftNode>()
  const roots = fromGuide(parseGuide(guide.map((msg) => msg.text)).roots, 0, byCode, guideNodes)
  const unassigned: DraftLesson[] = []
  const extras: DraftLesson[] = []
  // a tail of uncoded videos after the last lesson the guide lists is not part of the course
  const lastListed = guide.length
    ? Math.max(
        0,
        ...entries
          .filter(({ lesson }) => lesson.code && byCode.has(lesson.code))
          .map(({ lesson }) => lesson.messageId)
      )
    : 0

  const place = (node: DraftNode, lesson: DraftLesson, classifiedBy: ClassifiedBy): void => {
    node.lessons.push({ ...lesson, classifiedBy })
  }

  for (const { lesson, path } of entries) {
    const listed = lesson.code ? byCode.get(lesson.code) : undefined
    if (listed) place(listed, lesson, 'guide')
    else if (!lesson.code && lastListed > 0 && lesson.messageId > lastListed) extras.push(lesson)
    else if (path.length) place(descend(roots, path), lesson, 'caption')
    else unassigned.push(lesson)
  }

  return {
    strategy: guide.length ? 'guide' : 'captions',
    modules: sortTree(roots, guideNodes),
    unassigned: unassigned.sort(compareLessons),
    extras,
    materials
  }
}
