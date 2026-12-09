import { describe, expect, it, vi } from 'vitest'
import type { Todo } from '../types'
import {
  getStorage,
  loadTheme,
  loadTodos,
  parseTodos,
  serializeTodos,
  THEME_STORAGE_KEY,
  TODOS_STORAGE_KEY,
  writeRaw,
} from './storage'
import { MAX_TITLE_LENGTH } from './todos'

const sample: Todo[] = [
  { id: 'a', title: 'Купить молоко', completed: false, createdAt: 1700000000000 },
  { id: 'b', title: 'Позвонить маме', completed: true, createdAt: 1700000001000 },
]

const stored = (todos: unknown, version: unknown = 1) => JSON.stringify({ version, todos })

function quotaError() {
  return new DOMException('The quota has been exceeded.', 'QuotaExceededError')
}

describe('storage keys', () => {
  it('uses stable, namespaced keys', () => {
    expect(TODOS_STORAGE_KEY).toBe('todo-list:v1')
    expect(THEME_STORAGE_KEY).toBe('todo-list:theme')
  })
})

describe('serializeTodos / parseTodos', () => {
  it('round-trips a list unchanged', () => {
    expect(parseTodos(serializeTodos(sample))).toEqual(sample)
  })

  it('writes a versioned envelope with only the known fields', () => {
    const withExtra = [{ ...sample[0]!, extra: 'secret' } as Todo]
    expect(JSON.parse(serializeTodos(withExtra))).toEqual({
      version: 1,
      todos: [{ id: 'a', title: 'Купить молоко', completed: false, createdAt: 1700000000000 }],
    })
  })

  it('round-trips an empty list', () => {
    expect(serializeTodos([])).toBe('{"version":1,"todos":[]}')
    expect(parseTodos(serializeTodos([]))).toEqual([])
  })
})

describe('parseTodos is defensive', () => {
  it.each([
    ['null', null],
    ['an empty string', ''],
    ['broken JSON', '{"version":1,"todos":['],
    ['a JSON null', 'null'],
    ['a bare array', JSON.stringify(sample)],
    ['a string', '"hello"'],
    ['a number', '42'],
    ['a wrong version', stored(sample, 2)],
    ['a missing version', JSON.stringify({ todos: sample })],
    ['a string version', stored(sample, '1')],
    ['todos that are not an array', stored({ a: sample[0] })],
  ])('returns [] for %s', (_label, raw) => {
    expect(parseTodos(raw)).toEqual([])
  })

  it('drops malformed items and keeps the valid ones in order', () => {
    const raw = stored([
      sample[0],
      null,
      'text',
      42,
      [],
      { title: 'Без id', completed: false, createdAt: 1 },
      { id: 7, title: 'Числовой id', completed: false, createdAt: 1 },
      { id: '', title: 'Пустой id', completed: false, createdAt: 1 },
      { id: 'x'.repeat(101), title: 'Слишком длинный id', completed: false, createdAt: 1 },
      { id: 'no-title', completed: false, createdAt: 1 },
      { id: 'number-title', title: 5, completed: false, createdAt: 1 },
      { id: 'blank-title', title: '   \n ', completed: false, createdAt: 1 },
      sample[1],
    ])
    expect(parseTodos(raw)).toEqual(sample)
  })

  it('accepts an id of exactly 100 characters', () => {
    const id = 'x'.repeat(100)
    expect(parseTodos(stored([{ id, title: 'Ok', completed: false, createdAt: 1 }]))).toHaveLength(1)
  })

  it('normalises titles and caps them at the maximum length', () => {
    const raw = stored([
      { id: 'a', title: '  Много    пробелов\n ', completed: false, createdAt: 1 },
      { id: 'b', title: 'ж'.repeat(5000), completed: false, createdAt: 1 },
    ])
    const [first, second] = parseTodos(raw)
    expect(first?.title).toBe('Много пробелов')
    expect(second?.title).toBe('ж'.repeat(MAX_TITLE_LENGTH))
  })

  it('treats anything but `true` as not completed', () => {
    const raw = stored([
      { id: 'a', title: 'A', completed: 'true', createdAt: 1 },
      { id: 'b', title: 'B', completed: 1, createdAt: 1 },
      { id: 'c', title: 'C', createdAt: 1 },
      { id: 'd', title: 'D', completed: true, createdAt: 1 },
    ])
    expect(parseTodos(raw).map((todo) => todo.completed)).toEqual([false, false, false, true])
  })

  it('falls back to 0 for a missing or non-finite creation time', () => {
    const raw =
      '{"version":1,"todos":[' +
      '{"id":"a","title":"A","completed":false},' +
      '{"id":"b","title":"B","completed":false,"createdAt":"yesterday"},' +
      '{"id":"c","title":"C","completed":false,"createdAt":1e999},' +
      '{"id":"d","title":"D","completed":false,"createdAt":123}]}'
    expect(parseTodos(raw).map((todo) => todo.createdAt)).toEqual([0, 0, 0, 123])
  })

  it('keeps only the first task of each duplicated id', () => {
    const raw = stored([
      { id: 'a', title: 'Первая', completed: false, createdAt: 1 },
      { id: 'a', title: 'Дубль', completed: true, createdAt: 2 },
      { id: 'b', title: 'Вторая', completed: false, createdAt: 3 },
    ])
    expect(parseTodos(raw).map((todo) => todo.title)).toEqual(['Первая', 'Вторая'])
  })

  it('strips unknown fields from stored items, including a "__proto__" key', () => {
    const raw =
      '{"version":1,"todos":[{"id":"a","title":"Купить молоко","completed":false,"createdAt":1700000000000,' +
      '"color":"red","__proto__":{"polluted":true}}]}'
    const [first] = parseTodos(raw)
    expect(first).toEqual(sample[0])
    expect(Object.keys(first!)).toEqual(['id', 'title', 'completed', 'createdAt'])
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })
})

describe('getStorage', () => {
  it('returns localStorage when it works and writes nothing to check it', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    expect(getStorage()).toBe(window.localStorage)
    expect(setItem).not.toHaveBeenCalled()
    expect(window.localStorage.length).toBe(0)
  })

  it('still returns localStorage when writing is refused (full quota), so saved data stays readable', () => {
    window.localStorage.setItem(TODOS_STORAGE_KEY, serializeTodos(sample))
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw quotaError()
    })
    const storage = getStorage()
    expect(storage).toBe(window.localStorage)
    expect(loadTodos(storage)).toEqual(sample)
  })

  it('returns null when reading is refused', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Access denied', 'SecurityError')
    })
    expect(getStorage()).toBeNull()
  })

  it('returns null when merely reading window.localStorage throws (sandboxed iframe)', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Access denied', 'SecurityError')
    })
    expect(getStorage()).toBeNull()
  })
})

describe('loadTodos', () => {
  it('reads and parses the stored list', () => {
    window.localStorage.setItem(TODOS_STORAGE_KEY, serializeTodos(sample))
    expect(loadTodos(window.localStorage)).toEqual(sample)
  })

  it('returns [] when nothing is stored, storage is unavailable or reading throws', () => {
    expect(loadTodos(window.localStorage)).toEqual([])
    expect(loadTodos(null)).toEqual([])
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('boom')
    })
    expect(loadTodos(window.localStorage)).toEqual([])
  })

  it('ignores corrupted data instead of throwing', () => {
    window.localStorage.setItem(TODOS_STORAGE_KEY, '{definitely not json')
    expect(loadTodos(window.localStorage)).toEqual([])
  })
})

describe('writeRaw', () => {
  it('writes the value and reports success', () => {
    expect(writeRaw(window.localStorage, 'k', 'v')).toBe(true)
    expect(window.localStorage.getItem('k')).toBe('v')
  })

  it('reports failure when the quota is exceeded instead of throwing', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw quotaError()
    })
    expect(writeRaw(window.localStorage, 'k', 'v')).toBe(false)
  })

  it('reports failure when there is no storage', () => {
    expect(writeRaw(null, 'k', 'v')).toBe(false)
  })
})

describe('loadTheme', () => {
  it('returns a saved light or dark theme', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    expect(loadTheme(window.localStorage)).toBe('dark')
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light')
    expect(loadTheme(window.localStorage)).toBe('light')
  })

  it('returns null for a missing or unknown value', () => {
    expect(loadTheme(window.localStorage)).toBeNull()
    window.localStorage.setItem(THEME_STORAGE_KEY, 'sepia')
    expect(loadTheme(window.localStorage)).toBeNull()
  })

  it('returns null when storage is unavailable or reading throws', () => {
    expect(loadTheme(null)).toBeNull()
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('boom')
    })
    expect(loadTheme(window.localStorage)).toBeNull()
  })
})
