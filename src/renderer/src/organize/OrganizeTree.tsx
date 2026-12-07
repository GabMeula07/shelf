import { ChevronDown, ChevronRight, GripVertical, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { CourseTree, LessonView, NodeView } from '../../../shared/types'
import { normalizeTitle } from '../../../shared/titles'
import { ErrorBox } from '../ErrorBox'
import { heading } from '../course-view'
import { useRequest } from '../useRequest'
import { InlineTitle } from './InlineTitle'
import { createDragController, type DragController } from './drag-controller'
import { createSerial } from './serial'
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

/**
 * "Mover para…" como menu aberto à mão: um `<select>` fecharia a escolha no primeiro ↓ do teclado,
 * movendo o item sem a pessoa ter confirmado nada.
 */
function MoveMenu(props: {
  tree: CourseTree
  dragged: Dragged
  label: string
  onMove: MoveFn
}): React.JSX.Element | null {
  const { tree, dragged, label, onMove } = props
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const targets = moveTargets(tree, dragged)

  useEffect(() => {
    if (!open) return
    const outside = (e: MouseEvent): void => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', outside)
    return () => document.removeEventListener('mousedown', outside)
  }, [open])

  if (targets.length === 0) return null

  function step(e: React.KeyboardEvent, by: number): void {
    const items = [...(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const at = items.indexOf(document.activeElement as HTMLElement)
    items[(at + by + items.length) % items.length]?.focus()
    e.preventDefault()
  }

  return (
    <div
      className="org-move"
      ref={box}
      onKeyDown={(e) => {
        if (!open) return
        if (e.key === 'Escape') {
          e.stopPropagation()
          setOpen(false)
          box.current?.querySelector<HTMLElement>('button')?.focus()
        } else if (e.key === 'ArrowDown') step(e, 1)
        else if (e.key === 'ArrowUp') step(e, -1)
      }}
    >
      <button
        type="button"
        className="btn-ghost org-move-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Mover ${label} para…`}
        onClick={() => setOpen((on) => !on)}
      >
        Mover… <ChevronDown size={14} aria-hidden />
      </button>
      {open && (
        <ul className="org-move-menu" role="menu">
          {targets.map((target, i) => (
            <li key={i} role="none">
              <button
                type="button"
                role="menuitem"
                autoFocus={i === 0}
                onClick={() => {
                  setOpen(false)
                  onMove(dragged, target)
                }}
              >
                {/* o recuo da seção: o HTML engoliria espaços comuns */}
                {target.label.replace(/^ +/, (spaces) => '\u00a0'.repeat(spaces.length))}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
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
          <MoveMenu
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
        <MoveMenu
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

  // Um comando por vez e na ordem em que chegaram (o `run` do useRequest descartaria o segundo).
  // Devolve se o comando e o recarregamento deram certo.
  const serial = useRef(createSerial())
  const execute = (cmd: () => Promise<void>): Promise<boolean> =>
    serial.current(async () => {
      let ok = false
      last.current = cmd
      await request.run(async () => {
        await cmd()
        // o comando já valeu: "tentar de novo" só recarrega (repetir criaria outro módulo)
        last.current = () => Promise.resolve()
        await onChange()
        ok = true
      })
      return ok
    })
  const act: Act = (cmd) => void execute(cmd)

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
  const runDrag = async (command: Command): Promise<void> => {
    const ok = await execute(() =>
      command.op === 'moveLesson'
        ? window.api.organize.moveLesson(command.id, command.nodeId, command.position)
        : window.api.organize.moveNode(command.id, command.parentId, command.position)
    )
    // falhar (o comando ou o recarregamento) devolve o item ao lugar
    if (!ok) throw new Error('command failed')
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
