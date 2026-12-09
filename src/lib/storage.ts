import type { Theme, Todo } from '../types'
import { MAX_TITLE_LENGTH, normalizeTitle } from './todos'

export const TODOS_STORAGE_KEY = 'todo-list:v1'
export const THEME_STORAGE_KEY = 'todo-list:theme'
const STORAGE_VERSION = 1

interface StoredTodos {
  version: typeof STORAGE_VERSION
  todos: Todo[]
}

/**
 * Returns window.localStorage, or null when it cannot be read: merely touching the property throws in some
 * privacy modes and sandboxed iframes. Writing is not probed on purpose: a full quota must not hide the tasks
 * and the theme that are already saved; failed writes are reported by writeRaw instead.
 */
export function getStorage(): Storage | null {
  try {
    const storage = window.localStorage
    storage.getItem(TODOS_STORAGE_KEY)
    return storage
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Validates one stored task and rebuilds it with a fixed key order; returns null for anything malformed. */
function sanitizeTodo(value: unknown): Todo | null {
  if (!isRecord(value)) return null
  const { id, title, completed, createdAt } = value
  if (typeof id !== 'string' || id.length === 0 || id.length > 100) return null
  if (typeof title !== 'string') return null
  const cleanTitle = normalizeTitle(title.slice(0, MAX_TITLE_LENGTH * 4))
  if (!cleanTitle) return null
  return {
    id,
    title: cleanTitle,
    completed: completed === true,
    createdAt: typeof createdAt === 'number' && Number.isFinite(createdAt) ? createdAt : 0,
  }
}

/** Parses the stored JSON defensively: corrupted or foreign data never crashes the app. */
export function parseTodos(raw: string | null): Todo[] {
  if (!raw) return []
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return []
  }
  if (!isRecord(data) || data.version !== STORAGE_VERSION || !Array.isArray(data.todos)) return []

  const seen = new Set<string>()
  const todos: Todo[] = []
  for (const item of data.todos) {
    const todo = sanitizeTodo(item)
    if (todo && !seen.has(todo.id)) {
      seen.add(todo.id)
      todos.push(todo)
    }
  }
  return todos
}

export function serializeTodos(todos: readonly Todo[]): string {
  const data: StoredTodos = {
    version: STORAGE_VERSION,
    todos: todos.map(({ id, title, completed, createdAt }) => ({ id, title, completed, createdAt })),
  }
  return JSON.stringify(data)
}

export function loadTodos(storage: Storage | null = getStorage()): Todo[] {
  if (!storage) return []
  try {
    return parseTodos(storage.getItem(TODOS_STORAGE_KEY))
  } catch {
    return []
  }
}

/** Writes the serialized list; returns false when the browser refuses (quota, privacy mode). */
export function writeRaw(storage: Storage | null, key: string, value: string): boolean {
  if (!storage) return false
  try {
    storage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

export function loadTheme(storage: Storage | null = getStorage()): Theme | null {
  try {
    const value = storage?.getItem(THEME_STORAGE_KEY)
    return value === 'light' || value === 'dark' ? value : null
  } catch {
    return null
  }
}
