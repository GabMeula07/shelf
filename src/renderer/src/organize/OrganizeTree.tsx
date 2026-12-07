import { ChevronRight, Plus, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import type { CourseTree, LessonView, NodeView } from '../../../shared/types'
import { normalizeTitle } from '../../../shared/titles'
import { ErrorBox } from '../ErrorBox'
import { heading } from '../course-view'
import { useRequest } from '../useRequest'
import { InlineTitle } from './InlineTitle'
import type { Dragged } from './drop'
import { endPosition, moveTargets, type MoveTarget } from './targets'

type Props = {
  tree: CourseTree
  /** Recarrega a árvore depois de cada comando: as contagens vêm do banco. */
  onChange: () => Promise<void>
}

type Act = (task: () => Promise<void>) => void
type MoveFn = (dragged: Dragged, target: MoveTarget) => void

function MoveSelect(props: {
  tree: CourseTree
  dragged: Dragged
  label: string
  onMove: MoveFn
}): React.JSX.Element | null {
  const { tree, dragged, label, onMove } = props
  const targets = moveTargets(tree, dragged)
  if (targets.length === 0) return null
  return (
    <select
      className="org-move"
      aria-label={`Mover ${label} para…`}
      value=""
      onChange={(e) => {
        const target = targets[Number(e.target.value)]
        if (target) onMove(dragged, target)
      }}
    >
      <option value="" disabled>
        Mover para…
      </option>
      {targets.map((target, i) => (
        // espaços do começo recuam a seção; o HTML os engoliria
        <option key={i} value={i}>
          {target.label.replace(/^ +/, (spaces) => ' '.repeat(spaces.length))}
        </option>
      ))}
    </select>
  )
}

function LessonList(props: {
  lessons: LessonView[]
  tree: CourseTree
  act: Act
  move: MoveFn
  empty?: string
}): React.JSX.Element | null {
  const { lessons, tree, act, move, empty } = props
  if (lessons.length === 0) return empty ? <p className="org-empty dim">{empty}</p> : null
  return (
    <ul className="org-lessons">
      {lessons.map((lesson) => (
        <li key={lesson.id} className="org-item org-lesson">
          {lesson.code && <span className="mono faint">{lesson.code}</span>}
          <InlineTitle
            value={lesson.title}
            prefix={lesson.number}
            label={`aula ${heading(lesson)}`}
            onCommit={(title) => act(() => window.api.organize.renameLesson(lesson.id, title))}
          />
          <MoveSelect
            tree={tree}
            dragged={{ type: 'lesson', id: lesson.id }}
            label={`a aula ${heading(lesson)}`}
            onMove={move}
          />
        </li>
      ))}
    </ul>
  )
}

function NodeBlock(props: {
  node: NodeView
  tree: CourseTree
  act: Act
  move: MoveFn
  collapsed: Set<string>
  toggle: (id: string) => void
}): React.JSX.Element {
  const { node, tree, act, move, collapsed, toggle } = props
  const isModule = node.kind === 'module'
  const open = !collapsed.has(node.id)
  const dragged: Dragged = {
    type: 'node',
    id: node.id,
    kind: node.kind,
    hasChildren: node.children.length > 0
  }

  function remove(): void {
    const busy = node.total > 0 || node.children.length > 0
    const ok =
      !busy ||
      window.confirm(
        `Apagar o módulo “${heading(node)}”? As aulas dele vão para “Sem módulo” e as seções viram módulos. Nenhuma aula é apagada.`
      )
    if (ok) act(() => window.api.organize.deleteModule(node.id))
  }

  return (
    <section className={isModule ? 'module org-module' : 'org-section'}>
      <div className="org-head">
        <button
          type="button"
          className="org-chev"
          aria-expanded={open}
          aria-label={`${open ? 'Recolher' : 'Expandir'} ${heading(node)}`}
          onClick={() => toggle(node.id)}
        >
          <ChevronRight size={16} data-open={open} />
        </button>
        <InlineTitle
          value={node.title}
          prefix={node.number}
          label={`${isModule ? 'módulo' : 'seção'} ${heading(node)}`}
          onCommit={(title) => act(() => window.api.organize.renameNode(node.id, title))}
        />
        <span className="dim org-count">{node.total} aulas</span>
        <MoveSelect
          tree={tree}
          dragged={dragged}
          label={`${isModule ? 'o módulo' : 'a seção'} ${heading(node)}`}
          onMove={move}
        />
        {isModule && (
          <button
            type="button"
            className="btn-ghost org-delete"
            aria-label={`Apagar o módulo ${heading(node)}`}
            onClick={remove}
          >
            <Trash2 size={16} aria-hidden />
          </button>
        )}
      </div>
      {open && (
        <div className="org-body">
          <LessonList lessons={node.lessons} tree={tree} act={act} move={move} />
          {node.children.map((child) => (
            <NodeBlock
              key={child.id}
              node={child}
              tree={tree}
              act={act}
              move={move}
              collapsed={collapsed}
              toggle={toggle}
            />
          ))}
        </div>
      )}
    </section>
  )
}

export function OrganizeTree({ tree, onChange }: Props): React.JSX.Element {
  const request = useRequest()
  const last = useRef<(() => Promise<void>) | null>(null)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [newTitle, setNewTitle] = useState('')

  // um comando por vez (useRequest); a tela recarrega do banco quando ele termina
  const act: Act = (task) => {
    last.current = task
    void request.run(async () => {
      await task()
      await onChange()
    })
  }

  const move: MoveFn = (dragged, target) =>
    act(() =>
      dragged.type === 'lesson'
        ? window.api.organize.moveLesson(
            dragged.id,
            target.parentId,
            endPosition(tree, dragged, target)
          )
        : window.api.organize.moveNode(
            dragged.id,
            target.parentId,
            endPosition(tree, dragged, target)
          )
    )

  function toggle(id: string): void {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  function create(): void {
    const title = normalizeTitle(newTitle)
    if (title === null) return
    setNewTitle('')
    act(async () => {
      await window.api.organize.createModule(tree.id, title)
    })
  }

  return (
    <div className="organize">
      <div className="sticky">
        <ErrorBox request={request} onRetry={() => last.current && act(last.current)} />
      </div>
      {tree.modules.map((node) => (
        <NodeBlock
          key={node.id}
          node={node}
          tree={tree}
          act={act}
          move={move}
          collapsed={collapsed}
          toggle={toggle}
        />
      ))}
      <section className="module org-module org-unassigned">
        <h2 className="org-head">Sem módulo</h2>
        <div className="org-body">
          <LessonList
            lessons={tree.unassigned}
            tree={tree}
            act={act}
            move={move}
            empty="Nenhuma aula solta."
          />
        </div>
      </section>
      <form
        className="org-new"
        onSubmit={(e) => {
          e.preventDefault()
          create()
        }}
      >
        <input
          aria-label="Título do novo módulo"
          placeholder="Novo módulo"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
        />
        <button type="submit" className="btn-ghost" disabled={normalizeTitle(newTitle) === null}>
          <Plus size={16} aria-hidden /> Novo módulo
        </button>
      </form>
    </div>
  )
}
