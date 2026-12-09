import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { serializeTodos, TODOS_STORAGE_KEY } from '../lib/storage'
import type { Todo } from '../types'
import { useTodos } from './useTodos'

const saved = (): unknown => JSON.parse(window.localStorage.getItem(TODOS_STORAGE_KEY) ?? 'null')
const titles = (todos: readonly Todo[]) => todos.map((todo) => todo.title)

function seed(todos: Todo[]) {
  window.localStorage.setItem(TODOS_STORAGE_KEY, serializeTodos(todos))
}

function storageEvent(init: StorageEventInit) {
  window.dispatchEvent(new StorageEvent('storage', { storageArea: window.localStorage, ...init }))
}

const quota = () => new DOMException('The quota has been exceeded.', 'QuotaExceededError')

describe('useTodos', () => {
  it('starts with the saved list', () => {
    seed([{ id: 'a', title: 'Сохранённая', completed: true, createdAt: 5 }])
    const { result } = renderHook(() => useTodos())
    expect(result.current.todos).toEqual([{ id: 'a', title: 'Сохранённая', completed: true, createdAt: 5 }])
    expect(result.current.saveFailed).toBe(false)
  })

  it('starts empty with corrupted saved data and does not throw', () => {
    window.localStorage.setItem(TODOS_STORAGE_KEY, '{oops')
    const { result } = renderHook(() => useTodos())
    expect(result.current.todos).toEqual([])
  })

  it('add() normalises the text, puts the task on top and returns it', () => {
    const { result } = renderHook(() => useTodos())
    let added: Todo | null = null
    act(() => {
      result.current.actions.add('Первая')
    })
    act(() => {
      added = result.current.actions.add('  Вторая   задача ')
    })
    expect(added).toMatchObject({ title: 'Вторая задача', completed: false })
    expect(titles(result.current.todos)).toEqual(['Вторая задача', 'Первая'])
  })

  it('add() refuses whitespace-only text', () => {
    const { result } = renderHook(() => useTodos())
    let added: Todo | null = {} as Todo
    act(() => {
      added = result.current.actions.add(' \n\t ')
    })
    expect(added).toBeNull()
    expect(result.current.todos).toEqual([])
  })

  it('gives every task a unique id and a creation time', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1234)
    const { result } = renderHook(() => useTodos())
    act(() => {
      for (let index = 0; index < 20; index++) result.current.actions.add(`Задача ${index}`)
    })
    const ids = new Set(result.current.todos.map((todo) => todo.id))
    expect(ids.size).toBe(20)
    expect(result.current.todos.every((todo) => todo.createdAt === 1234)).toBe(true)
  })

  it('saves every change to localStorage', () => {
    const { result } = renderHook(() => useTodos())
    act(() => {
      result.current.actions.add('Купить молоко')
    })
    const id = result.current.todos[0]!.id
    expect(saved()).toEqual({ version: 1, todos: [expect.objectContaining({ id, title: 'Купить молоко' })] })

    act(() => result.current.actions.toggle(id))
    expect(saved()).toMatchObject({ todos: [{ id, completed: true }] })

    act(() => result.current.actions.edit(id, 'Купить кефир'))
    expect(saved()).toMatchObject({ todos: [{ id, title: 'Купить кефир' }] })

    act(() => result.current.actions.remove(id))
    expect(saved()).toEqual({ version: 1, todos: [] })
  })

  it('writes nothing on mount: the stored list is already up to date', () => {
    seed([{ id: 'a', title: 'A', completed: false, createdAt: 1 }])
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    renderHook(() => useTodos())
    expect(setItem).not.toHaveBeenCalled()
  })

  it.each([
    ['data of a newer format version', JSON.stringify({ version: 2, todos: [{ id: 'a', title: 'A' }] })],
    ['corrupted JSON', '{"version":1,"todos":[{"id":'],
  ])('leaves %s untouched until the list is changed', (_label, raw) => {
    window.localStorage.setItem(TODOS_STORAGE_KEY, raw)
    const { result } = renderHook(() => useTodos())
    expect(result.current.todos).toEqual([])
    expect(window.localStorage.getItem(TODOS_STORAGE_KEY)).toBe(raw)

    act(() => {
      result.current.actions.add('Новая')
    })
    expect(saved()).toMatchObject({ version: 1, todos: [{ title: 'Новая' }] })
  })

  it('keeps the action callbacks stable across renders', () => {
    const { result } = renderHook(() => useTodos())
    const first = result.current.actions
    act(() => {
      result.current.actions.add('Что-то')
    })
    expect(result.current.actions).toBe(first)
  })

  it('restore() and reorder() round-trip through storage', () => {
    seed([
      { id: 'a', title: 'A', completed: false, createdAt: 1 },
      { id: 'b', title: 'B', completed: true, createdAt: 2 },
      { id: 'c', title: 'C', completed: false, createdAt: 3 },
    ])
    const { result } = renderHook(() => useTodos())
    const b = result.current.todos[1]!

    act(() => result.current.actions.clearCompleted())
    expect(titles(result.current.todos)).toEqual(['A', 'C'])
    act(() => result.current.actions.restore([{ todo: b, index: 1, afterId: 'a', beforeId: 'c' }]))
    expect(titles(result.current.todos)).toEqual(['A', 'B', 'C'])

    act(() => result.current.actions.reorder(['c', 'a']))
    expect(titles(result.current.todos)).toEqual(['C', 'B', 'A'])
    expect(saved()).toMatchObject({ todos: [{ id: 'c' }, { id: 'b' }, { id: 'a' }] })
  })

  describe('sync with other tabs', () => {
    it('takes the list written by another tab', () => {
      const { result } = renderHook(() => useTodos())
      const incoming = serializeTodos([{ id: 'x', title: 'Из другой вкладки', completed: false, createdAt: 1 }])
      act(() => storageEvent({ key: TODOS_STORAGE_KEY, newValue: incoming }))
      expect(titles(result.current.todos)).toEqual(['Из другой вкладки'])
    })

    it('does not write the incoming list straight back (no ping-pong between tabs)', () => {
      const { result } = renderHook(() => useTodos())
      const setItem = vi.spyOn(Storage.prototype, 'setItem')
      const incoming = serializeTodos([{ id: 'x', title: 'X', completed: false, createdAt: 1 }])
      act(() => storageEvent({ key: TODOS_STORAGE_KEY, newValue: incoming }))
      expect(result.current.todos).toHaveLength(1)
      expect(setItem).not.toHaveBeenCalled()
    })

    it('empties the list when another tab clears the storage', () => {
      seed([{ id: 'a', title: 'A', completed: false, createdAt: 1 }])
      const { result } = renderHook(() => useTodos())
      act(() => storageEvent({ key: null, newValue: null }))
      expect(result.current.todos).toEqual([])
    })

    it('ignores other keys and other storage areas', () => {
      seed([{ id: 'a', title: 'A', completed: false, createdAt: 1 }])
      const { result } = renderHook(() => useTodos())
      act(() => storageEvent({ key: 'todo-list:theme', newValue: 'dark' }))
      act(() =>
        storageEvent({ key: TODOS_STORAGE_KEY, newValue: serializeTodos([]), storageArea: window.sessionStorage }),
      )
      expect(titles(result.current.todos)).toEqual(['A'])
    })

    it('keeps working normally after a sync', () => {
      const { result } = renderHook(() => useTodos())
      const incoming = serializeTodos([{ id: 'x', title: 'X', completed: false, createdAt: 1 }])
      act(() => storageEvent({ key: TODOS_STORAGE_KEY, newValue: incoming }))
      act(() => {
        result.current.actions.add('Y')
      })
      expect(titles(result.current.todos)).toEqual(['Y', 'X'])
      expect(saved()).toMatchObject({ todos: [{ title: 'Y' }, { title: 'X' }] })
    })
  })

  describe('when saving fails', () => {
    it('reports saveFailed when the list cannot be written, and recovers once it can', () => {
      const realSetItem = Storage.prototype.setItem
      let full = true
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
        if (full && key === TODOS_STORAGE_KEY) throw quota()
        realSetItem.call(this, key, value)
      })
      const { result } = renderHook(() => useTodos())

      act(() => {
        result.current.actions.add('Не сохранится')
      })
      expect(result.current.saveFailed).toBe(true)
      expect(titles(result.current.todos)).toEqual(['Не сохранится'])

      full = false
      act(() => {
        result.current.actions.add('Сохранится')
      })
      expect(result.current.saveFailed).toBe(false)
      expect(saved()).toMatchObject({ todos: [{ title: 'Сохранится' }, { title: 'Не сохранится' }] })
    })

    it('still shows the saved tasks when the quota is full, and reports the failure on the first save', () => {
      seed([{ id: 'a', title: 'Сохранённая', completed: false, createdAt: 1 }])
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw quota()
      })
      const { result } = renderHook(() => useTodos())
      expect(titles(result.current.todos)).toEqual(['Сохранённая'])
      expect(result.current.saveFailed).toBe(false)

      act(() => {
        result.current.actions.add('Только в памяти')
      })
      expect(titles(result.current.todos)).toEqual(['Только в памяти', 'Сохранённая'])
      expect(result.current.saveFailed).toBe(true)
    })

    it('works in memory when storage cannot be accessed at all', () => {
      vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
        throw new DOMException('Access denied', 'SecurityError')
      })
      const { result } = renderHook(() => useTodos())
      expect(result.current.saveFailed).toBe(true)
      act(() => {
        result.current.actions.add('Только в памяти')
      })
      expect(titles(result.current.todos)).toEqual(['Только в памяти'])
    })
  })
})
