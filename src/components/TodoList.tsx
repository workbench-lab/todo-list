import { AnimatePresence, Reorder } from 'motion/react'
import { useCallback, useLayoutEffect, useMemo, useRef } from 'react'
import type { Todo } from '../types'
import { REORDER_HINT_ID, TodoItem, type GrabKey } from './TodoItem'
import styles from './TodoList.module.css'

export type KeyboardMovePhase = 'grab' | 'move' | 'drop' | 'cancel'

interface TodoListProps {
  todos: readonly Todo[]
  /** Called with the id and the id of the row that should take focus if the toggled row leaves the view. */
  onToggle: (id: string, focusNextId: string | null) => void
  onEdit: (id: string, title: string) => void
  /** Called with the id and the id of the row that should take focus afterwards, if any. */
  onDelete: (id: string, focusNextId: string | null) => void
  onReorder: (orderedIds: readonly string[]) => void
  /** Progress of a keyboard move (Space, arrows, Space or Escape); position is 1-based within the visible rows. */
  onKeyboardMove?: (phase: KeyboardMovePhase, id: string, position: number, total: number) => void
}

/** The row to focus once `id` leaves the list: the next one, else the previous one. */
function neighbourOf(ids: readonly string[], id: string): string | null {
  const index = ids.indexOf(id)
  return ids[index + 1] ?? ids[index - 1] ?? null
}

export function TodoList(props: TodoListProps) {
  const { todos } = props
  const ids = useMemo(() => todos.map((todo) => todo.id), [todos])

  // The row callbacks read the latest ids and props from here, so they never change and memo(TodoItem)
  // re-renders only the rows whose task changed.
  const latest = useRef({ ...props, ids })
  useLayoutEffect(() => {
    latest.current = { ...props, ids }
  })

  // A ref, not state: motion moves or restores the grabbed row within the same key event that changes it.
  const grabbedId = useRef<string | null>(null)

  const handleToggle = useCallback((id: string) => {
    const { ids, onToggle } = latest.current
    onToggle(id, neighbourOf(ids, id))
  }, [])

  const handleEdit = useCallback((id: string, title: string) => latest.current.onEdit(id, title), [])

  const handleDelete = useCallback((id: string) => {
    const { ids, onDelete } = latest.current
    onDelete(id, neighbourOf(ids, id))
  }, [])

  const handleReorder = useCallback((orderedIds: string[], moved: string) => {
    const { onReorder, onKeyboardMove } = latest.current
    onReorder(orderedIds)
    if (moved === grabbedId.current) onKeyboardMove?.('move', moved, orderedIds.indexOf(moved) + 1, orderedIds.length)
  }, [])

  // Mirrors motion's keyboard grab: Space grabs and drops, Escape cancels, and any blur of the row drops it.
  const listRef = useRef<HTMLUListElement>(null)

  const handleGrabKey = useCallback((id: string, key: GrabKey) => {
    const { ids, onKeyboardMove } = latest.current
    const wasGrabbed = grabbedId.current === id
    if (key === 'space') grabbedId.current = wasGrabbed ? null : id
    else if (wasGrabbed) grabbedId.current = null
    else return
    if (key === 'blur') return
    const phase = key === 'escape' ? 'cancel' : wasGrabbed ? 'drop' : 'grab'
    onKeyboardMove?.(phase, id, ids.indexOf(id) + 1, ids.length)
  }, [])

  return (
    <>
      <Reorder.Group
        ref={listRef}
        as="ul"
        axis="y"
        values={ids}
        onReorder={handleReorder}
        className={styles.list}
        aria-label="Задачи"
      >
        <AnimatePresence initial={false}>
          {todos.map((todo) => (
            <TodoItem
              key={todo.id}
              todo={todo}
              onToggle={handleToggle}
              onEdit={handleEdit}
              onDelete={handleDelete}
              onGrabKey={handleGrabKey}
              dragBounds={listRef}
            />
          ))}
        </AnimatePresence>
      </Reorder.Group>
      <p id={REORDER_HINT_ID} className="visually-hidden">
        Стрелки вверх и вниз — переход между задачами, Enter — редактировать, Delete — удалить. Пробел — взять
        задачу, стрелки — переместить, пробел — отпустить, Escape — отменить перемещение.
      </p>
    </>
  )
}
