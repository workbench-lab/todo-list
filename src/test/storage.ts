import { serializeTodos, TODOS_STORAGE_KEY } from '../lib/storage'
import type { Todo } from '../types'

type TodoSeed = Pick<Todo, 'title'> & Partial<Todo>

/** Builds tasks with predictable ids (t1, t2, …) unless an id is given. */
export function makeTodos(...seeds: TodoSeed[]): Todo[] {
  return seeds.map((seed, index) => ({
    id: seed.id ?? `t${index + 1}`,
    title: seed.title,
    completed: seed.completed ?? false,
    createdAt: seed.createdAt ?? 1_700_000_000_000 + index,
  }))
}

/** Writes tasks to localStorage the way the app does, before the app is rendered. */
export function seedTodos(...seeds: TodoSeed[]): Todo[] {
  const todos = makeTodos(...seeds)
  window.localStorage.setItem(TODOS_STORAGE_KEY, serializeTodos(todos))
  return todos
}

/** The parsed JSON the app saved, or null. */
export function readSaved(): { version: number; todos: Todo[] } | null {
  const raw = window.localStorage.getItem(TODOS_STORAGE_KEY)
  return raw === null ? null : (JSON.parse(raw) as { version: number; todos: Todo[] })
}

/** Simulates another tab of the app writing a new list (the browser fires `storage` only in other tabs). */
export function storageEventFromAnotherTab(todos: Todo[] | null, raw?: string) {
  const newValue = raw ?? (todos === null ? null : serializeTodos(todos))
  if (newValue === null) window.localStorage.removeItem(TODOS_STORAGE_KEY)
  else window.localStorage.setItem(TODOS_STORAGE_KEY, newValue)
  window.dispatchEvent(
    new StorageEvent('storage', { key: TODOS_STORAGE_KEY, newValue, storageArea: window.localStorage }),
  )
}
