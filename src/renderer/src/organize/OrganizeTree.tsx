import { ChevronRight, GripVertical, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { CourseTree, LessonView, NodeView } from '../../../shared/types'
import { normalizeTitle } from '../../../shared/titles'
import { ErrorBox } from '../ErrorBox'
import { heading } from '../course-view'
import { useRequest } from '../useRequest'
import { InlineTitle } from './InlineTitle'
import { createDragController, type DragController } from './drag-controller'
import type { Command, Dragged } from './drop'
import { endPosition, moveTargets, type MoveTarget } from './targets'

type Props = {
  tree: CourseTree
  /** Recarrega a árvore depois de cada comando: as contagens vêm do banco. */
  onChange: () => Promise<void>
}

type Act = (task: () => Promise<void>) => void
type MoveFn = (dragged: Dragged, target: MoveTarget) => void

const Grip = (): React.JSX.Element => (
  <span className="org-grip" data-drag-handle title="Arrastar" aria-hidden>
    <GripVertical size={16} />
  </span>
)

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
  /** O módulo ou seção dono da lista; `null` é "Sem módulo". */
  owner: NodeView | null
  tree: CourseTree
  act: Act
  move: MoveFn
  empty?: string
}): React.JSX.Element {
  const { lessons, owner, tree, act, move, empty } = props
  return (
    <ul
      className="org-lessons"
      data-drop-zone
      data-holds="lessons"
      data-parent-id={owner?.id ?? ''}
      data-parent-kind={owner?.kind ?? 'root'}
    >
      {lessons.length === 0 && empty && <li className="org-empty dim">{empty}</li>}
      {lessons.map((lesson) => (
        <li
          key={lesson.id}
          className="org-item org-lesson"
          data-drag-item
          data-drag-type="lesson"
          data-drag-id={lesson.id}
        >
          <Grip />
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
    <section
      className={isModule ? 'module org-module' : 'org-section'}
      data-drag-item
      data-drag-type="node"
      data-drag-id={node.id}
      data-drag-kind={node.kind}
      data-has-children={node.children.length > 0}
    >
      <div
        className="org-head"
        data-drop-header
        data-node-id={node.id}
        data-node-kind={node.kind}
        data-lesson-count={node.lessons.length}
      >
        <Grip />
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
          <LessonList lessons={node.lessons} owner={node} tree={tree} act={act} move={move} />
          {isModule && (
            <div
              className="org-sections"
              data-drop-zone
              data-holds="nodes"
              data-parent-id={node.id}
              data-parent-kind="module"
            >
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
  const rootRef = useRef<HTMLDivElement>(null)
  const controller = useRef<DragController | null>(null)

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

  // o controlador vive enquanto a tela vive; o comando certo vem sempre da renderização mais nova
  const dragCommand = useRef<(command: Command) => Promise<void>>(() => Promise.resolve())
  const runDrag = (command: Command): Promise<void> => {
    let failed = false
    const task = async (): Promise<void> => {
      try {
        if (command.op === 'moveLesson') {
          await window.api.organize.moveLesson(command.id, command.nodeId, command.position)
        } else {
          await window.api.organize.moveNode(command.id, command.parentId, command.position)
        }
      } catch (error) {
        failed = true
        throw error
      }
    }
    last.current = task
    return request
      .run(async () => {
        await task()
        await onChange()
      })
      .then(() => {
        if (failed) throw new Error('command failed')
      })
  }

  useEffect(() => {
    dragCommand.current = runDrag
  })

  useEffect(() => {
    if (!rootRef.current) return
    const instance = createDragController(rootRef.current, (command) =>
      dragCommand.current(command)
    )
    controller.current = instance
    return () => {
      instance.destroy()
      controller.current = null
    }
  }, [])

  // a árvore ou o que está recolhido mudou: o DOM é outro, os arrastáveis se refazem
  useEffect(() => {
    controller.current?.refresh()
  }, [tree, collapsed])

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
    <div className="organize" ref={rootRef}>
      <div className="sticky">
        <ErrorBox request={request} onRetry={() => last.current && act(last.current)} />
      </div>
      <div
        className="org-modules"
        data-drop-zone
        data-holds="nodes"
        data-parent-id=""
        data-parent-kind="root"
      >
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
      </div>
      <section className="module org-module org-unassigned">
        <h2 className="org-head">Sem módulo</h2>
        <div className="org-body">
          <LessonList
            lessons={tree.unassigned}
            owner={null}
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
