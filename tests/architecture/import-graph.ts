import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'

export type Edge = { from: string; to: string }

export type Unit = 'shared' | 'renderer' | 'preload' | 'platform' | 'legacy' | `module:${string}`

// Captura o especificador de import/export ... from, import '<x>' e import('<x>').
const SPECIFIER_RE =
  /(?:\b(?:import|export)\b[^'"`;]*?\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])([^'"\n]+)\1/g

const SUFFIXES = ['', '.ts', '.tsx', '.d.ts', '/index.ts', '/index.tsx']

const toPosix = (p: string): string => p.split('\\').join('/')

function resolveFile(base: string): string | null {
  for (const suffix of SUFFIXES) {
    const candidate = base + suffix
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
  }
  return null
}

export function collectImports(rootDir: string, srcDir = 'src'): Edge[] {
  const srcAbs = resolve(rootDir, srcDir)
  const files = (readdirSync(srcAbs, { recursive: true }) as string[])
    .filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'))
    .map((f) => resolve(srcAbs, f))
    .filter((f) => statSync(f).isFile())

  const edges: Edge[] = []
  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    for (const match of source.matchAll(SPECIFIER_RE)) {
      const specifier = match[2].split('?')[0]
      if (!specifier.startsWith('.')) continue
      const target = resolveFile(resolve(dirname(file), specifier))
      if (!target) continue
      const rel = toPosix(relative(srcAbs, target))
      if (rel.startsWith('..')) continue
      edges.push({
        from: toPosix(relative(rootDir, file)),
        to: toPosix(relative(rootDir, target))
      })
    }
  }
  return edges
}

export function unitOf(file: string): Unit {
  if (file.startsWith('src/shared/')) return 'shared'
  if (file.startsWith('src/renderer/')) return 'renderer'
  if (file.startsWith('src/preload/')) return 'preload'
  if (file.startsWith('src/main/platform/')) return 'platform'
  const mod = /^src\/main\/modules\/([^/]+)\//.exec(file)
  if (mod) return `module:${mod[1]}`
  return 'legacy'
}
