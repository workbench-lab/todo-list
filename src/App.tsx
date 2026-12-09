import { AnimatePresence, motion, MotionConfig } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import styles from './App.module.css'
import { Confetti } from './components/Confetti'
import { EmptyState } from './components/EmptyState'
import { FilterTabs } from './components/FilterTabs'
import { Header } from './components/Header'
import { AlertIcon, GripIcon } from './components/icons'
import { TodoInput } from './components/TodoInput'
import { TodoList, type KeyboardMovePhase } from './components/TodoList'
import { UndoToast, type ToastState } from './components/UndoToast'
import { useFilter } from './hooks/useFilter'
import { useNow } from './hooks/useNow'
import { useTheme } from './hooks/useTheme'
import { useTodos } from './hooks/useTodos'
import { createBurst, type Burst } from './lib/confetti'
import { isTextEntry, undoShortcutHint } from './lib/dom'
import { pluralize, TASK_FORMS } from './lib/format'
import { collectRemoved, filterTodos, getStats, matchesFilter } from './lib/todos'
import type { RemovedEntry } from './types'

interface UndoState {
  id: number
  /** Removals since the toast appeared, oldest first; undone newest first, so each batch finds its neighbours. */
  batches: RemovedEntry[][]
}

/** A little longer than the longest confetti piece (1.1 s plus up to 0.08 s of delay). */
const BURST_LIFETIME_MS = 1400

const EASE = [0.4, 0, 0.2, 1] as const

function remainingText(active: number): string {
  if (active === 0) return 'Активных задач нет'
  const verb = pluralize(active, ['Осталась', 'Осталось', 'Осталось'])
  return `${verb} ${active} ${pluralize(active, TASK_FORMS)}`
}

function withUndoHint(text: string): string {
  const hint = undoShortcutHint()
  return hint ? `${text} ${hint}` : text
}

/**
 * Grows from and collapses to zero height, so the filters and the footer do not make the card jump when the
 * first task is added or the last one removed. No clipping (it would cut focus rings): the content fades out
 * before the height has shrunk much and fades in only once there is room for it.
 */
function Collapsible({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <motion.div
      initial={{ height: 0, opacity: 0 }}
      animate={{
        height: 'auto',
        opacity: 1,
        transition: { height: { duration: 0.28, ease: EASE }, opacity: { delay: 0.14, duration: 0.18 } },
      }}
      exit={{
        height: 0,
        opacity: 0,
        transition: { height: { duration: 0.28, ease: EASE }, opacity: { duration: 0.12 } },
      }}
    >
      <div className={className}>{children}</div>
    </motion.div>
  )
}

function focusedRowId(): string | null {
  return document.activeElement?.closest('[data-todo-id]')?.getAttribute('data-todo-id') ?? null
}

function focusRow(id: string | null, fallback: HTMLElement | null) {
  const focusedBefore = document.activeElement
  requestAnimationFrame(() => {
    // If the user has already moved the focus somewhere else during this frame, leave it there.
    const focusedNow = document.activeElement
    if (focusedNow !== focusedBefore && focusedNow !== null && focusedNow !== document.body) return
    const row = id ? document.querySelector<HTMLElement>(`[data-todo-id="${CSS.escape(id)}"]`) : null
    ;(row ?? fallback)?.focus()
  })
}

export default function App() {
  const { todos, actions, saveFailed } = useTodos()
  const { filter, setFilter } = useFilter()
  const { theme, toggleTheme } = useTheme()
  const now = useNow()
  const inputRef = useRef<HTMLInputElement>(null)
  const clearRef = useRef<HTMLButtonElement>(null)

  const stats = useMemo(() => getStats(todos), [todos])
  const visibleTodos = useMemo(() => filterTodos(todos, filter), [todos, filter])

  const [undo, setUndo] = useState<UndoState | null>(null)
  const undoCounter = useRef(0)
  const [burst, setBurst] = useState<Burst | null>(null)
  const burstCounter = useRef(0)
  const [announcement, setAnnouncement] = useState({ id: 0, text: '' })

  // Handlers read the current state from here instead of closing over it, so they keep one identity
  // and memo(TodoItem) can skip the rows that did not change.
  const latest = useRef({ todos, stats, filter, undo })
  useLayoutEffect(() => {
    latest.current = { todos, stats, filter, undo }
  })

  // Pieces left at their end positions are invisible but would still widen the page on a phone.
  useEffect(() => {
    if (!burst) return
    const timer = window.setTimeout(() => setBurst(null), BURST_LIFETIME_MS)
    return () => window.clearTimeout(timer)
  }, [burst])

  const announce = useCallback((text: string) => {
    setAnnouncement((previous) => ({ id: previous.id + 1, text }))
  }, [])

  const pushUndo = useCallback((entries: RemovedEntry[]) => {
    const id = ++undoCounter.current
    setUndo((previous) => ({ id, batches: [...(previous?.batches ?? []), entries] }))
  }, [])

  const handleAdd = useCallback(
    (title: string) => {
      if (!actions.add(title)) return
      // A new task is active: leave the «done» view so it does not seem to vanish.
      if (latest.current.filter === 'completed') setFilter('all')
      announce('Задача добавлена')
    },
    [actions, setFilter, announce],
  )

  const handleToggle = useCallback(
    (id: string, focusNextId: string | null) => {
      const { todos: current, stats: currentStats, filter: currentFilter } = latest.current
      const todo = current.find((item) => item.id === id)
      if (!todo) return
      const focusWasInRow = focusedRowId() === id
      actions.toggle(id)
      if (!todo.completed && currentStats.active === 1) {
        setBurst(createBurst(++burstCounter.current))
        announce('Все задачи выполнены!')
      }
      // The row leaves the filtered view with the focus inside it: hand the focus on before it falls to <body>.
      if (focusWasInRow && !matchesFilter({ ...todo, completed: !todo.completed }, currentFilter)) {
        focusRow(focusNextId, inputRef.current)
      }
    },
    [actions, announce],
  )

  const handleDelete = useCallback(
    (id: string, focusNextId: string | null) => {
      const removed = collectRemoved(latest.current.todos, (item) => item.id === id)
      if (removed.length === 0) return
      const focusWasInRow = focusedRowId() === id
      actions.remove(id)
      pushUndo(removed)
      announce(withUndoHint('Задача удалена.'))
      if (focusWasInRow) focusRow(focusNextId, inputRef.current)
    },
    [actions, pushUndo, announce],
  )

  const handleClearCompleted = useCallback(() => {
    const { todos: current, filter: currentFilter } = latest.current
    const removed = collectRemoved(current, (todo) => todo.completed)
    if (removed.length === 0) return
    // The button is about to be disabled (or unmounted with the footer), which would drop the focus to <body>.
    const focusWasOnButton = document.activeElement === clearRef.current
    actions.clearCompleted()
    pushUndo(removed)
    announce(withUndoHint(`Удалено выполненных задач: ${removed.length}.`))
    if (focusWasOnButton) {
      const firstLeft = current.find((todo) => !todo.completed && matchesFilter(todo, currentFilter))
      focusRow(firstLeft?.id ?? null, inputRef.current)
    }
  }, [actions, pushUndo, announce])

  const handleUndo = useCallback(() => {
    const { undo: current, filter: currentFilter } = latest.current
    if (!current) return
    const focusWasInToast = document.activeElement?.closest('[data-undo-toast]') != null
    const newestFirst = [...current.batches].reverse()
    for (const batch of newestFirst) actions.restore(batch)
    setUndo(null)
    announce('Удаление отменено')
    if (focusWasInToast) {
      // The toast goes away: continue from the most recently removed task that this view shows.
      const target = newestFirst.flat().find((entry) => matchesFilter(entry.todo, currentFilter))
      focusRow(target?.todo.id ?? null, inputRef.current)
    }
  }, [actions, announce])

  const handleUndoExpire = useCallback(() => setUndo(null), [])

  const handleKeyboardMove = useCallback(
    (phase: KeyboardMovePhase, id: string, position: number, total: number) => {
      const where = `Позиция ${position} из ${total}`
      switch (phase) {
        case 'grab': {
          const title = latest.current.todos.find((todo) => todo.id === id)?.title ?? 'Задача'
          announce(
            `«${title}»: взята. ${where}. Стрелки\u00a0— переместить, пробел\u00a0— отпустить, Escape\u00a0— отменить`,
          )
          break
        }
        case 'move':
          announce(where)
          break
        case 'drop':
          announce(`Задача отпущена. ${where}`)
          break
        case 'cancel':
          announce('Перемещение отменено')
          break
      }
    },
    [announce],
  )

  // «/» jumps to the new-task field from anywhere on the page. The physical key counts too: on the Russian
  // layout it types «.», and «/» itself needs Shift.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const isSlash = event.key === '/' || (event.code === 'Slash' && !event.shiftKey)
      if (!isSlash || event.ctrlKey || event.metaKey || event.altKey) return
      if (isTextEntry(event.target)) return
      event.preventDefault()
      inputRef.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const toast: ToastState | null = useMemo(
    () => (undo ? { id: undo.id, count: undo.batches.reduce((sum, batch) => sum + batch.length, 0) } : null),
    [undo],
  )

  return (
    <MotionConfig reducedMotion="user">
      <div className={styles.backdrop} aria-hidden="true" />
      <main className={styles.page}>
        <section className={styles.card} aria-labelledby="app-title">
          <div className={styles.headerWrap}>
            <Header now={now} stats={stats} theme={theme} onToggleTheme={toggleTheme} />
            <div className={styles.confettiAnchor}>
              <Confetti burst={burst} />
            </div>
          </div>

          {saveFailed && (
            <p className={styles.warning} role="alert">
              <AlertIcon size={18} className={styles.warningIcon} />
              <span>
                Браузер не даёт сохранить задачи (хранилище недоступно или переполнено). Изменения пропадут после
                закрытия вкладки.
              </span>
            </p>
          )}

          <TodoInput onAdd={handleAdd} inputRef={inputRef} />

          {/* One grid item, so no grid gap appears or disappears with the filters, the footer or the list:
              their spacing lives inside the blocks that grow and collapse. */}
          <div>
            <AnimatePresence initial={false}>
              {stats.total > 0 && (
                <Collapsible key="filters" className={styles.filtersSlot}>
                  <FilterTabs filter={filter} stats={stats} onChange={setFilter} />
                </Collapsible>
              )}
            </AnimatePresence>

            {/* The rows and the empty state overlap in one cell while one replaces the other,
                so the card height follows the taller of the two. */}
            <div className={styles.listArea}>
              {/* Keyed by filter like the list: a tab switch swaps the empty state at once, no fading ghost. */}
              <AnimatePresence initial={false} key={`empty-${filter}`}>
                {visibleTodos.length === 0 && (
                  <EmptyState key="empty" filter={filter} hasTodos={stats.total > 0} />
                )}
              </AnimatePresence>
              {/* Always mounted, so the last row still animates out. */}
              <TodoList
                // A new list per filter: switching tabs swaps rows at once instead of animating leftovers out.
                key={`list-${filter}`}
                todos={visibleTodos}
                onToggle={handleToggle}
                onEdit={actions.edit}
                onDelete={handleDelete}
                onReorder={actions.reorder}
                onKeyboardMove={handleKeyboardMove}
              />
            </div>

            <AnimatePresence initial={false}>
              {stats.total > 0 && (
                <Collapsible key="footer" className={styles.footerSlot}>
                  <footer className={styles.footer}>
                    <span className={styles.remaining}>{remainingText(stats.active)}</span>
                    <button
                      ref={clearRef}
                      type="button"
                      className={styles.clear}
                      onClick={handleClearCompleted}
                      disabled={stats.completed === 0}
                    >
                      Очистить выполненные
                    </button>
                  </footer>
                </Collapsible>
              )}
            </AnimatePresence>
          </div>
        </section>

        {/* Pointer hints only: the rows describe their keyboard shortcuts to screen readers themselves. */}
        {stats.total > 0 && (
          <p className={styles.hints} aria-hidden="true">
            <span className={styles.hintPointer}>Двойной клик&nbsp;— изменить</span>
            <span className={styles.hintPointer}>·</span>
            <span className={styles.hintDrag}>
              Потяните за <GripIcon size={14} className={styles.hintIcon} />, чтобы поменять порядок
            </span>
            <span className={styles.hintPointer}>·</span>
            <span className={styles.hintPointer}>
              <kbd>/</kbd>&nbsp;— новая задача
            </span>
          </p>
        )}

      </main>

      <UndoToast toast={toast} onUndo={handleUndo} onExpire={handleUndoExpire} />

      <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
        <span key={announcement.id}>{announcement.text}</span>
      </div>
    </MotionConfig>
  )
}
