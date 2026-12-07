import { randomUUID } from 'node:crypto'
import type { Db } from '../../platform/db/database'
import type { CourseStructure, StructureNode } from '../catalog'
import type { LinkTarget } from './link-rules'

export type StoredFile = {
  id: string
  courseId: string
  packageName: string
  relPath: string
  link: LinkTarget
  linkedBy: 'rule' | 'manual'
}

type FileRow = {
  id: string
  course_id: string
  package_name: string
  rel_path: string
  link_kind: LinkTarget['kind']
  link_id: string
  linked_by: 'rule' | 'manual'
}

const toStored = (row: FileRow): StoredFile => ({
  id: row.id,
  courseId: row.course_id,
  packageName: row.package_name,
  relPath: row.rel_path,
  link: { kind: row.link_kind, id: row.link_id },
  linkedBy: row.linked_by
})

/** Dono de `material_files` e `material_packages`: o que foi extraído e a que cada arquivo se liga. */
export class MaterialFiles {
  constructor(private readonly db: Db) {}

  markReady(courseId: string, name: string, dir: string): void {
    this.db.run(
      `INSERT OR REPLACE INTO material_packages (course_id, name, dir, extracted_at)
       VALUES (?, ?, ?, ?)`,
      courseId,
      name,
      dir,
      Date.now()
    )
  }

  readyDir(courseId: string, name: string): string | null {
    return (
      this.db.get<{ dir: string }>(
        'SELECT dir FROM material_packages WHERE course_id = ? AND name = ?',
        courseId,
        name
      )?.dir ?? null
    )
  }

  /**
   * Refaz os arquivos do pacote. Quem já existe mantém o id; a ligação manual fica, a por
   * regra é trocada; o que não está mais no pacote sai.
   */
  replaceFiles(
    courseId: string,
    packageName: string,
    files: { relPath: string; link: LinkTarget }[]
  ): void {
    this.db.transaction(() => {
      const existing = new Map(
        this.db
          .all<FileRow>(
            'SELECT * FROM material_files WHERE course_id = ? AND package_name = ?',
            courseId,
            packageName
          )
          .map((row) => [row.rel_path, row])
      )
      const keep = new Set(files.map((file) => file.relPath))
      for (const [relPath, row] of existing) {
        if (!keep.has(relPath)) this.db.run('DELETE FROM material_files WHERE id = ?', row.id)
      }
      for (const { relPath, link } of files) {
        const row = existing.get(relPath)
        if (!row) {
          this.db.run(
            `INSERT INTO material_files
               (id, course_id, package_name, rel_path, link_kind, link_id, linked_by)
             VALUES (?, ?, ?, ?, ?, ?, 'rule')`,
            randomUUID(),
            courseId,
            packageName,
            relPath,
            link.kind,
            link.id
          )
        } else if (row.linked_by === 'rule') {
          this.db.run(
            'UPDATE material_files SET link_kind = ?, link_id = ? WHERE id = ?',
            link.kind,
            link.id,
            row.id
          )
        }
      }
    })
  }

  listByCourse(courseId: string): StoredFile[] {
    return this.db
      .all<FileRow>(
        'SELECT * FROM material_files WHERE course_id = ? ORDER BY package_name, rel_path',
        courseId
      )
      .map(toStored)
  }

  get(fileId: string): StoredFile | null {
    const row = this.db.get<FileRow>('SELECT * FROM material_files WHERE id = ?', fileId)
    return row ? toStored(row) : null
  }

  setManualLink(fileId: string, target: LinkTarget): void {
    this.db.run(
      "UPDATE material_files SET link_kind = ?, link_id = ?, linked_by = 'manual' WHERE id = ?",
      target.kind,
      target.id,
      fileId
    )
  }

  forTargets(courseId: string, targets: LinkTarget[]): StoredFile[] {
    return this.listByCourse(courseId).filter((file) =>
      targets.some((target) => target.kind === file.link.kind && target.id === file.link.id)
    )
  }
}

const nodeIds = (nodes: StructureNode[]): string[] =>
  nodes.flatMap((node) => [node.id, ...nodeIds(node.children)])
const lessonIds = (nodes: StructureNode[]): string[] =>
  nodes.flatMap((node) => [...node.lessons.map((l) => l.id), ...lessonIds(node.children)])

/** A ligação do arquivo; se a aula ou o nó alvo não existe mais na estrutura, o curso. */
export function effectiveLink(
  file: Pick<StoredFile, 'link'>,
  structure: CourseStructure
): LinkTarget {
  const { link } = file
  const course: LinkTarget = { kind: 'course', id: structure.id }
  if (link.kind === 'node') return nodeIds(structure.modules).includes(link.id) ? link : course
  if (link.kind === 'lesson') {
    const all = [...lessonIds(structure.modules), ...structure.unassigned.map((l) => l.id)]
    return all.includes(link.id) ? link : course
  }
  return course
}
