import { Reorder, useDragControls, useMotionValue, type Variants } from 'motion/react'
import {
  memo,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
} from 'react'
import { MAX_TITLE_LENGTH, normalizeTitle } from '../lib/todos'
import type { Todo } from '../types'
import { CheckIcon, GripIcon, PencilIcon, TrashIcon } from './icons'
import styles from './TodoItem.module.css'

/** Row keys that grab, drop or cancel a keyboard move, plus the blur that ends one (motion drops the grab then too). */
export type GrabKey = 'space' | 'escape' | 'blur'

interface TodoItemProps {
  todo: Todo
  onToggle: (id: string) => void
  onEdit: (id: string, title: string) => void
  onDelete: (id: string) => void
  onGrabKey: (id: string, key: GrabKey) => void
  /** The list element: a dragged row cannot leave it (no drops outside, no page growing while dragging). */
  dragBounds: RefObject<HTMLUListElement | null>
}

export const REORDER_HINT_ID = 'todo-reorder-hint'

const COLLAPSE = { delay: 0.22, duration: 0.24, ease: [0.4, 0, 0.2, 1] } as const

const itemVariants: Variants = {
  hidden: { opacity: 0, height: 0, marginBottom: 0, overflow: 'hidden', scale: 1, '--lift': 0 },
  visible: {
    opacity: 1,
    height: 'auto',
    marginBottom: 8,
    scale: 1,
    '--lift': 0,
    transition: { type: 'spring', stiffness: 420, damping: 36, mass: 0.9, opacity: { duration: 0.2 } },
    transitionEnd: { overflow: 'visible' },
  },
  exit: {
    opacity: 0,
    height: 0,
    marginBottom: 0,
    overflow: 'hidden',
    // The emptied (inert) slot stays under the pointer for a moment, so the second click of a
    // double-click or double-tap cannot land on the row that would otherwise slide up into its place.
    transition: { opacity: { duration: 0.16 }, height: COLLAPSE, marginBottom: COLLAPSE },
  },
  dragging: { scale: 1.02, '--lift': 1, transition: { type: 'spring', stiffness: 500, damping: 30 } },
}

const supportsFieldSizing = typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content') === true

/** Grows the edit field to its text where `field-sizing: content` is not supported. */
function fitToContent(field: HTMLTextAreaElement) {
  if (supportsFieldSizing) return
  field.style.height = 'auto'
  if (field.scrollHeight > 0) field.style.height = `${field.scrollHeight}px`
}

function TodoItemComponent({ todo, onToggle, onEdit, onDelete, onGrabKey, dragBounds }: TodoItemProps) {
  const dragControls = useDragControls()
  // A motion value, not just a variant value: motion re-renders a value it tracks when transitionEnd sets it,
  // while an untracked one only reached the DOM on the next unrelated render, clipping a new row's shadow.
  const overflow = useMotionValue('hidden')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(todo.title)
  const itemRef = useRef<HTMLLIElement>(null)
  const editRef = useRef<HTMLTextAreaElement>(null)
  /** Set once an edit is committed or cancelled, so the blur that follows does not commit it again. */
  const editClosed = useRef(true)
  /** The title the open edit started from: an untouched editor must not write it back over another tab's rename. */
  const editStartTitle = useRef(todo.title)

  // Layout effect: the fallback height must be set before the first paint, or a long task flashes one line high.
  useLayoutEffect(() => {
    if (!editing) return
    const field = editRef.current
    if (!field) return
    fitToContent(field)
    field.focus()
    field.setSelectionRange(field.value.length, field.value.length)
  }, [editing])

  const startEditing = () => {
    editStartTitle.current = todo.title
    setDraft(todo.title)
    editClosed.current = false
    setEditing(true)
  }

  const finishEditing = (save: boolean, restoreFocus: boolean) => {
    if (editClosed.current) return
    editClosed.current = true
    if (save) {
      const title = normalizeTitle(draft)
      // An emptied text cancels the edit instead of deleting the task by surprise.
      if (title && title !== editStartTitle.current && title !== todo.title) onEdit(todo.id, title)
    }
    setEditing(false)
    if (restoreFocus) requestAnimationFrame(() => itemRef.current?.focus())
  }

  const onItemKeyDown = (event: KeyboardEvent<HTMLLIElement>) => {
    // Only keys pressed on the row itself; keys from the checkbox, buttons or the edit field are theirs.
    if (event.target !== event.currentTarget || editing) return
    if (event.key === 'Enter') {
      event.preventDefault()
      startEditing()
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      onDelete(todo.id)
    } else if (event.key === ' ' && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey) {
      // The same conditions under which motion's own handler, which runs next, grabs or drops the row.
      // No preventDefault here: motion ignores keys that were already handled.
      onGrabKey(todo.id, 'space')
    } else if (event.key === 'Escape' && !event.altKey && !event.ctrlKey && !event.metaKey) {
      onGrabKey(todo.id, 'escape')
    }
  }

  const onItemBlur = (event: FocusEvent<HTMLLIElement>) => {
    if (event.target === event.currentTarget) onGrabKey(todo.id, 'blur')
  }

  const onEditKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return
    // A title is a single line, so Shift+Enter saves too instead of adding a break that saving would drop.
    if (event.key === 'Enter') {
      event.preventDefault()
      finishEditing(true, true)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      finishEditing(false, true)
    }
  }

  const onDeleteClick = (event: MouseEvent<HTMLButtonElement>) => {
    // The second click of a double-click belongs to the first one, not to the row that replaces this one.
    if (event.detail > 1) return
    onDelete(todo.id)
  }

  return (
    <Reorder.Item
      ref={itemRef}
      value={todo.id}
      as="li"
      className={styles.item}
      style={{ overflow }}
      data-todo-id={todo.id}
      data-completed={todo.completed || undefined}
      dragListener={false}
      dragControls={dragControls}
      dragConstraints={dragBounds}
      dragElastic={0}
      layout="position"
      variants={itemVariants}
      initial="hidden"
      animate="visible"
      exit="exit"
      whileDrag="dragging"
      aria-label={todo.completed ? `${todo.title}, выполнена` : todo.title}
      aria-describedby={REORDER_HINT_ID}
      onKeyDown={onItemKeyDown}
      onBlur={onItemBlur}
    >
      <div className={styles.card} data-editing={editing || undefined}>
        <div
          className={styles.handle}
          aria-hidden="true"
          title="Перетащите, чтобы изменить порядок"
          onPointerDown={(event) => {
            if (editing) return
            event.preventDefault()
            dragControls.start(event)
          }}
        >
          <GripIcon size={18} />
        </div>

        <label className={styles.check}>
          <input
            type="checkbox"
            className={styles.checkbox}
            checked={todo.completed}
            onChange={() => onToggle(todo.id)}
            aria-label={todo.title}
          />
          <span className={styles.box} aria-hidden="true">
            <svg viewBox="0 0 24 24" className={styles.tick}>
              <path d="M6 12.5l4 4L18 8.5" />
            </svg>
          </span>
        </label>

        {editing ? (
          <textarea
            ref={editRef}
            className={styles.editInput}
            rows={1}
            value={draft}
            maxLength={MAX_TITLE_LENGTH}
            onChange={(event) => {
              setDraft(event.target.value)
              fitToContent(event.target)
            }}
            onKeyDown={onEditKeyDown}
            onBlur={() => finishEditing(true, false)}
            aria-label="Изменить задачу"
            enterKeyHint="done"
            autoComplete="off"
          />
        ) : (
          <span className={styles.title} onDoubleClick={startEditing}>
            <span className={styles.text}>{todo.title}</span>
          </span>
        )}

        <div
          className={styles.actions}
          // Keep focus in the field: a click on the save button, not the blur, finishes the edit, and a
          // click next to it (such as a double-click's second click where the pencil was) changes nothing.
          onPointerDown={editing ? (event) => event.preventDefault() : undefined}
        >
          {editing ? (
            <button
              type="button"
              className={`${styles.action} ${styles.save}`}
              onClick={() => finishEditing(true, true)}
              aria-label="Сохранить изменения"
              title="Сохранить (Enter)"
            >
              <CheckIcon size={18} strokeWidth={2.4} />
            </button>
          ) : (
            <>
              <button
                type="button"
                className={styles.action}
                onClick={startEditing}
                aria-label={`Редактировать: ${todo.title}`}
                title="Редактировать"
              >
                <PencilIcon size={18} />
              </button>
              <button
                type="button"
                className={`${styles.action} ${styles.danger}`}
                onClick={onDeleteClick}
                aria-label={`Удалить: ${todo.title}`}
                title="Удалить"
              >
                <TrashIcon size={18} />
              </button>
            </>
          )}
        </div>
      </div>
    </Reorder.Item>
  )
}

export const TodoItem = memo(TodoItemComponent)
