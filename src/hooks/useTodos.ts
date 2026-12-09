import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { createId } from '../lib/id'
import { getStorage, loadTodos, parseTodos, serializeTodos, TODOS_STORAGE_KEY, writeRaw } from '../lib/storage'
import { createTodo, todosReducer } from '../lib/todos'
import type { RemovedEntry, Todo } from '../types'

export interface TodoActions {
  /** Adds a task to the top of the list; returns it, or null when the text is empty after normalisation. */
  add: (title: string) => Todo | null
  toggle: (id: string) => void
  edit: (id: string, title: string) => void
  remove: (id: string) => void
  clearCompleted: () => void
  /** Re-inserts one batch of removed tasks next to their former neighbours. */
  restore: (entries: readonly RemovedEntry[]) => void
  /** Applies a new order of the visible subset of tasks. */
  reorder: (orderedIds: readonly string[]) => void
}

/**
 * The task list, persisted to localStorage on every change and kept in sync
 * with other open tabs of the app through the `storage` event.
 */
export function useTodos() {
  const [storage] = useState(getStorage)
  const [initial] = useState(() => {
    const loaded = loadTodos(storage)
    return { todos: loaded, serialized: serializeTodos(loaded) }
  })
  const [todos, dispatch] = useReducer(todosReducer, initial.todos)
  const [saveFailed, setSaveFailed] = useState(storage === null)
  // Starts as «already saved», so mounting writes nothing: data this version cannot read (corrupted or from a
  // newer version) stays untouched until the user actually changes the list.
  const lastSerialized = useRef(initial.serialized)

  useEffect(() => {
    const serialized = serializeTodos(todos)
    if (serialized === lastSerialized.current) return
    lastSerialized.current = serialized
    setSaveFailed(!writeRaw(storage, TODOS_STORAGE_KEY, serialized))
  }, [todos, storage])

  useEffect(() => {
    if (!storage) return
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea && event.storageArea !== storage) return
      if (event.key !== null && event.key !== TODOS_STORAGE_KEY) return
      const next = parseTodos(event.key === null ? null : event.newValue)
      // Mark the incoming state as already saved so it is not written straight back.
      lastSerialized.current = serializeTodos(next)
      dispatch({ type: 'replace', todos: next })
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [storage])

  const actions = useMemo<TodoActions>(
    () => ({
      add: (title) => {
        const todo = createTodo(title, createId(), Date.now())
        if (!todo.title) return null
        dispatch({ type: 'add', todo })
        return todo
      },
      toggle: (id) => dispatch({ type: 'toggle', id }),
      edit: (id, title) => dispatch({ type: 'edit', id, title }),
      remove: (id) => dispatch({ type: 'remove', id }),
      clearCompleted: () => dispatch({ type: 'clearCompleted' }),
      restore: (entries) => dispatch({ type: 'restore', entries }),
      reorder: (orderedIds) => dispatch({ type: 'reorder', orderedIds }),
    }),
    [],
  )

  return { todos, actions, saveFailed }
}
