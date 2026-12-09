import type { Filter, RemovedEntry, Todo } from '../types'

export const MAX_TITLE_LENGTH = 200

/** Trims the text, collapses any whitespace run (incl. line breaks) to one space and caps the length. */
export function normalizeTitle(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE_LENGTH).trim()
}

export function createTodo(title: string, id: string, now: number): Todo {
  return { id, title: normalizeTitle(title), completed: false, createdAt: now }
}

export function matchesFilter(todo: Todo, filter: Filter): boolean {
  if (filter === 'active') return !todo.completed
  if (filter === 'completed') return todo.completed
  return true
}

export function filterTodos(todos: readonly Todo[], filter: Filter): Todo[] {
  return todos.filter((todo) => matchesFilter(todo, filter))
}

export interface TodoStats {
  total: number
  active: number
  completed: number
}

export function getStats(todos: readonly Todo[]): TodoStats {
  const completed = todos.reduce((count, todo) => count + (todo.completed ? 1 : 0), 0)
  return { total: todos.length, active: todos.length - completed, completed }
}

/**
 * Applies a new order of a visible subset (e.g. only active tasks) to the full list:
 * the slots the subset occupied are refilled in the new order, every other task keeps its place.
 * Returns the original array when the order is unchanged or does not match the list.
 */
export function applyVisibleOrder(todos: readonly Todo[], orderedIds: readonly string[]): readonly Todo[] {
  const subset = new Set(orderedIds)
  if (subset.size !== orderedIds.length) return todos

  const byId = new Map(todos.map((todo) => [todo.id, todo]))
  if (orderedIds.some((id) => !byId.has(id))) return todos

  let cursor = 0
  let changed = false
  const next = todos.map((todo) => {
    if (!subset.has(todo.id)) return todo
    const replacement = byId.get(orderedIds[cursor++]!)!
    if (replacement !== todo) changed = true
    return replacement
  })
  return changed ? next : todos
}

/**
 * Re-inserts removed tasks where they were: right below the task that was above them, else right above
 * the task that was below them, else at their former index (clamped). Entries go in ascending index order,
 * so a run of neighbours removed together anchors on the ones restored just before it.
 * Tasks that already exist again are skipped.
 */
export function restoreTodos(todos: readonly Todo[], entries: readonly RemovedEntry[]): readonly Todo[] {
  const existing = new Set(todos.map((todo) => todo.id))
  const toRestore = entries
    .filter((entry) => !existing.has(entry.todo.id))
    .sort((a, b) => a.index - b.index)
  if (toRestore.length === 0) return todos

  const next = [...todos]
  const positionOf = (id: string | null) => (id === null ? -1 : next.findIndex((todo) => todo.id === id))
  for (const { todo, index, afterId, beforeId } of toRestore) {
    if (existing.has(todo.id)) continue
    existing.add(todo.id)
    const after = positionOf(afterId)
    const before = positionOf(beforeId)
    const at = after !== -1 ? after + 1 : before !== -1 ? before : Math.max(0, Math.min(index, next.length))
    next.splice(at, 0, todo)
  }
  return next
}

/** The tasks matching `predicate` with their positions and neighbours, captured before they are removed (for undo). */
export function collectRemoved(todos: readonly Todo[], predicate: (todo: Todo) => boolean): RemovedEntry[] {
  const removed: RemovedEntry[] = []
  todos.forEach((todo, index) => {
    if (!predicate(todo)) return
    removed.push({ todo, index, afterId: todos[index - 1]?.id ?? null, beforeId: todos[index + 1]?.id ?? null })
  })
  return removed
}

export type TodosAction =
  | { type: 'add'; todo: Todo }
  | { type: 'toggle'; id: string }
  | { type: 'edit'; id: string; title: string }
  | { type: 'remove'; id: string }
  | { type: 'clearCompleted' }
  | { type: 'restore'; entries: readonly RemovedEntry[] }
  | { type: 'reorder'; orderedIds: readonly string[] }
  | { type: 'replace'; todos: readonly Todo[] }

export function todosReducer(state: readonly Todo[], action: TodosAction): readonly Todo[] {
  switch (action.type) {
    case 'add': {
      if (!action.todo.title || state.some((todo) => todo.id === action.todo.id)) return state
      return [action.todo, ...state]
    }
    case 'toggle': {
      if (!state.some((todo) => todo.id === action.id)) return state
      return state.map((todo) => (todo.id === action.id ? { ...todo, completed: !todo.completed } : todo))
    }
    case 'edit': {
      const title = normalizeTitle(action.title)
      const current = state.find((todo) => todo.id === action.id)
      if (!title || !current || current.title === title) return state
      return state.map((todo) => (todo.id === action.id ? { ...todo, title } : todo))
    }
    case 'remove': {
      const next = state.filter((todo) => todo.id !== action.id)
      return next.length === state.length ? state : next
    }
    case 'clearCompleted': {
      const next = state.filter((todo) => !todo.completed)
      return next.length === state.length ? state : next
    }
    case 'restore':
      return restoreTodos(state, action.entries)
    case 'reorder':
      return applyVisibleOrder(state, action.orderedIds)
    case 'replace':
      return action.todos
    default:
      return state
  }
}
