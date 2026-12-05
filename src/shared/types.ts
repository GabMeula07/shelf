export type PathSegment = { level: number; number: string | null; title: string }

export type ParsedCaption = {
  code: string | null
  number: string | null
  title: string
  path: PathSegment[]
}
