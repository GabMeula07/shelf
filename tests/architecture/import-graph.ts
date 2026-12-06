import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'

export type Edge = { from: string; to: string }

export type Unit = 'shared' | 'renderer' | 'preload' | 'platform' | 'legacy' | `module:${string}`

// Captura o especificador de import/export ... from, import '<x>' e import('<x>').
const SPECIFIER_RE =
  /(?:\b(?:import|export)\b[^'"`;]*?\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"`])([^'"`$\n]+)\1/g

const SUFFIXES = ['', '.ts', '.tsx', '.d.ts', '/index.ts', '/index.tsx']

const toPosix = (p: string): string => p.split('\\').join('/')

const JS_EXT_RE = /\.(?:jsx?|mjs)$/

function resolveFile(base: string): string | null {
  // moduleResolution "bundler": './x.js' pode apontar para x.ts / x.tsx.
  if (JS_EXT_RE.test(base)) {
    const stem = base.replace(JS_EXT_RE, '')
    for (const ext of ['.ts', '.tsx']) {
      const candidate = stem + ext
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
    }
  }
  for (const suffix of SUFFIXES) {
    const candidate = base + suffix
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
  }
  return null
}

// Caminhos absolutos de todos os .ts/.tsx sob srcDir.
export function listSourceFiles(rootDir: string, srcDir = 'src'): string[] {
  const srcAbs = resolve(rootDir, srcDir)
  return (readdirSync(srcAbs, { recursive: true }) as string[])
    .filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'))
    .map((f) => resolve(srcAbs, f))
    .filter((f) => statSync(f).isFile())
}

function walk(rootDir: string, srcDir: string): { edges: Edge[]; unresolved: Edge[] } {
  const srcAbs = resolve(rootDir, srcDir)
  const files = listSourceFiles(rootDir, srcDir)

  const edges: Edge[] = []
  const unresolved: Edge[] = []
  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    for (const match of source.matchAll(SPECIFIER_RE)) {
      const specifier = match[2].split('?')[0]
      if (!specifier.startsWith('.')) continue
      const raw = resolve(dirname(file), specifier)
      const from = toPosix(relative(rootDir, file))
      const target = resolveFile(raw)
      if (!target) {
        // Só é "não resolvido" se nem o caminho existe em disco (assets existentes ficam de fora).
        if (!existsSync(raw)) unresolved.push({ from, to: toPosix(relative(rootDir, raw)) })
        continue
      }
      const rel = toPosix(relative(srcAbs, target))
      if (rel.startsWith('..')) continue
      edges.push({ from, to: toPosix(relative(rootDir, target)) })
    }
  }
  return { edges, unresolved }
}

export function collectImports(rootDir: string, srcDir = 'src'): Edge[] {
  return walk(rootDir, srcDir).edges
}

// Imports relativos que não apontam para nenhum arquivo existente.
export function collectUnresolved(rootDir: string, srcDir = 'src'): Edge[] {
  return walk(rootDir, srcDir).unresolved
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
