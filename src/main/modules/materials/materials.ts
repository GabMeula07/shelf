import { randomUUID } from 'node:crypto'
import { closeSync, copyFileSync, mkdirSync, openSync, rmSync, writeSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import type {
  CourseMaterials,
  LessonMaterialGroup,
  MaterialFileView,
  MaterialLinkView
} from '../../../shared/types'
import type { Db } from '../../platform/db/database'
import type { CatalogRepository, CourseStructure, StructureNode } from '../catalog'
import type { TelegramGateway } from '../telegram'
import { linkFile, type LinkTarget } from './link-rules'
import { MaterialFiles, effectiveLink, type StoredFile } from './material-files'
import { groupPackages, type MaterialPackage } from './packages'
import { extractZip } from './zip-extract'

const BLOCK = 1048576

type MaterialsCatalog = Pick<
  CatalogRepository,
  'listMaterials' | 'getCoursePeer' | 'getCourseStructure' | 'lessonPath' | 'getLesson'
>

export type MaterialsDeps = {
  db: Db
  catalog: MaterialsCatalog
  gateway: Pick<TelegramGateway, 'openMedia'>
  /** Onde os pacotes extraídos ficam: `<rootDir>/<courseId>/<pacote>/`. */
  rootDir: string
  /** Onde o pacote baixado espera para ser extraído; some ao fim, com sucesso ou falha. */
  tmpDir: string
}

const COURSE_LABEL = 'Materiais do curso'

// o nome de um pacote vira nome de pasta: nada que o sistema de arquivos leia como caminho
const folderName = (name: string): string => {
  const visible = [...name].filter((char) => char.charCodeAt(0) >= 32).join('')
  const safe = visible.replace(/[\\/:*?"<>|]/g, '_').trim()
  return safe === '' || safe === '.' || safe === '..' ? 'pacote' : safe
}

const nodeLabel = (node: StructureNode): string =>
  node.number ? `${node.number} · ${node.title}` : node.title

const allNodes = (nodes: StructureNode[]): StructureNode[] =>
  nodes.flatMap((node) => [node, ...allNodes(node.children)])

/** Porta do módulo: pacotes do curso, o que foi extraído e a ligação de cada arquivo. */
export class Materials {
  private readonly files: MaterialFiles
  // Um download por vez, na ordem em que foram pedidos.
  private queue: Promise<void> = Promise.resolve()
  private readonly queued = new Set<string>()
  private readonly failed = new Set<string>()
  private stopped = false

  constructor(private readonly deps: MaterialsDeps) {
    this.files = new MaterialFiles(deps.db)
  }

  list(courseId: string): CourseMaterials {
    const structure = this.deps.catalog.getCourseStructure(courseId)
    const packages = groupPackages(this.deps.catalog.listMaterials(courseId)).map((pkg) => ({
      id: pkg.id,
      name: pkg.name,
      kind: pkg.kind,
      parts: pkg.parts.length,
      sizeBytes: pkg.sizeBytes,
      state: this.stateOf(courseId, pkg)
    }))
    const files = this.files.listByCourse(courseId).map((file) => this.view(file, structure))
    return { packages, files }
  }

  /** Enfileira o pacote e volta; quem pergunta o estado vê `downloading` até terminar. */
  download(courseId: string, packageId: string): void {
    const pkg = this.packagesOf(courseId).find((candidate) => candidate.id === packageId)
    if (!pkg) throw new Error('MATERIAL_NOT_FOUND')
    if (this.files.readyDir(courseId, pkg.name) || this.queued.has(pkg.id)) return
    this.failed.delete(pkg.id)
    this.queued.add(pkg.id)
    this.queue = this.queue
      .then(() => this.fetch(courseId, pkg))
      // o pacote fica `failed` e "Tentar de novo" começa do zero
      .catch(() => {
        this.failed.add(pkg.id)
      })
      .finally(() => this.queued.delete(pkg.id))
  }

  /** Os arquivos ligados à aula, à seção, ao módulo e ao curso, nessa ordem. */
  forLesson(lessonId: string): LessonMaterialGroup[] {
    const { courseId, nodeIds } = this.deps.catalog.lessonPath(lessonId)
    const structure = this.deps.catalog.getCourseStructure(courseId)
    const nodes = new Map(allNodes(structure.modules).map((node) => [node.id, node]))
    const scopes: { scope: LessonMaterialGroup['scope']; target: LinkTarget }[] = [
      { scope: 'lesson', target: { kind: 'lesson', id: lessonId } },
      ...nodeIds.map((id) => ({
        scope: nodes.get(id)?.kind === 'section' ? ('section' as const) : ('module' as const),
        target: { kind: 'node' as const, id }
      })),
      { scope: 'course', target: { kind: 'course', id: structure.id } }
    ]
    const stored = this.files.listByCourse(courseId)
    const groups: LessonMaterialGroup[] = []
    for (const { scope, target } of scopes) {
      const files = stored
        .filter((file) => {
          const link = effectiveLink(file, structure)
          return link.kind === target.kind && link.id === target.id
        })
        .map((file) => this.view(file, structure))
      if (files.length > 0) {
        groups.push({ scope, label: this.labelOf(target, structure), files })
      }
    }
    return groups
  }

  /** Muda a ligação à mão; uma nova extração do pacote não a desfaz. */
  link(fileId: string, target: LinkTarget): void {
    const file = this.files.get(fileId)
    if (!file) throw new Error('MATERIAL_NOT_FOUND')
    const structure = this.deps.catalog.getCourseStructure(file.courseId)
    const actual = effectiveLink({ link: target }, structure)
    if (actual.kind !== target.kind || actual.id !== target.id)
      throw new Error('MATERIAL_NOT_FOUND')
    this.files.setManualLink(fileId, target)
  }

  /** Caminho absoluto do arquivo, ou da pasta que o contém; sempre dentro da pasta do pacote. */
  resolve(fileId: string, what: 'file' | 'folder'): string {
    const file = this.files.get(fileId)
    const dir = file && this.files.readyDir(file.courseId, file.packageName)
    if (!file || !dir) throw new Error('MATERIAL_NOT_FOUND')
    const base = resolve(dir)
    const path = resolve(base, ...file.relPath.split('/'))
    if (!path.startsWith(base + sep)) throw new Error('MATERIAL_NOT_FOUND')
    return what === 'folder' ? dirname(path) : path
  }

  /** O que já está rodando termina sem iniciar mais nada. */
  stop(): void {
    this.stopped = true
  }

  private packagesOf(courseId: string): MaterialPackage[] {
    return groupPackages(this.deps.catalog.listMaterials(courseId))
  }

  private stateOf(
    courseId: string,
    pkg: MaterialPackage
  ): 'pending' | 'downloading' | 'ready' | 'failed' {
    if (this.files.readyDir(courseId, pkg.name)) return 'ready'
    if (this.queued.has(pkg.id)) return 'downloading'
    return this.failed.has(pkg.id) ? 'failed' : 'pending'
  }

  private labelOf(link: LinkTarget, structure: CourseStructure): string {
    if (link.kind === 'node') {
      const node = allNodes(structure.modules).find((candidate) => candidate.id === link.id)
      return node ? nodeLabel(node) : COURSE_LABEL
    }
    if (link.kind === 'lesson') {
      const lessons = [
        ...allNodes(structure.modules).flatMap((n) => n.lessons),
        ...structure.unassigned
      ]
      const lesson = lessons.find((candidate) => candidate.id === link.id)
      if (!lesson) return COURSE_LABEL
      return lesson.number ? `Aula ${lesson.number} · ${lesson.title}` : lesson.title
    }
    return COURSE_LABEL
  }

  private view(file: StoredFile, structure: CourseStructure): MaterialFileView {
    const target = effectiveLink(file, structure)
    const link: MaterialLinkView = { ...target, label: this.labelOf(target, structure) }
    return {
      id: file.id,
      name: file.relPath.slice(file.relPath.lastIndexOf('/') + 1),
      relPath: file.relPath,
      packageName: file.packageName,
      link,
      linkedBy: file.linkedBy
    }
  }

  private async fetch(courseId: string, pkg: MaterialPackage): Promise<void> {
    const work = join(this.deps.tmpDir, `materiais-${randomUUID()}`)
    const downloaded = join(work, 'baixado')
    const finalDir = join(this.deps.rootDir, courseId, folderName(pkg.name))
    mkdirSync(work, { recursive: true })
    try {
      await this.downloadParts(courseId, pkg, downloaded)
      rmSync(finalDir, { recursive: true, force: true })
      let relPaths: string[]
      if (pkg.kind === 'zip') {
        relPaths = await extractZip(downloaded, finalDir)
      } else {
        const name = folderName(pkg.name)
        mkdirSync(finalDir, { recursive: true })
        copyFileSync(downloaded, join(finalDir, name))
        relPaths = [name]
      }
      const structure = this.deps.catalog.getCourseStructure(courseId)
      this.files.replaceFiles(
        courseId,
        pkg.name,
        relPaths.map((relPath) => ({ relPath, link: linkFile(relPath, structure) }))
      )
      this.files.markReady(courseId, pkg.name, finalDir)
    } catch (error) {
      rmSync(finalDir, { recursive: true, force: true })
      throw error
    } finally {
      rmSync(work, { recursive: true, force: true })
    }
  }

  // as partes em ordem, uma depois da outra, no mesmo arquivo
  private async downloadParts(
    courseId: string,
    pkg: MaterialPackage,
    target: string
  ): Promise<void> {
    const peer = this.deps.catalog.getCoursePeer(courseId)
    const fd = openSync(target, 'w')
    try {
      for (const part of pkg.parts) {
        const media = await this.deps.gateway.openMedia(peer, part.messageId)
        const blocks = Math.ceil(media.sizeBytes / BLOCK)
        for (let index = 0; index < blocks; index++) {
          if (this.stopped) throw new Error('CANCELLED')
          const block = await media.fetchBlock(index)
          const expected = Math.min(BLOCK, media.sizeBytes - index * BLOCK)
          if (block.length !== expected) throw new Error(`bloco ${index}: ${block.length} bytes`)
          writeSync(fd, block)
        }
      }
    } finally {
      closeSync(fd)
    }
  }
}
