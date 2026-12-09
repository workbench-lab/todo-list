import { describe, expect, it } from 'vitest'
import type { RemovedEntry, Todo } from '../types'
import {
  applyVisibleOrder,
  collectRemoved,
  createTodo,
  filterTodos,
  getStats,
  matchesFilter,
  MAX_TITLE_LENGTH,
  normalizeTitle,
  restoreTodos,
  todosReducer,
  type TodosAction,
} from './todos'

function todo(id: string, completed = false): Todo {
  return { id, title: `Задача ${id}`, completed, createdAt: 1 }
}

/** A frozen list, so any accidental mutation inside the reducer throws. */
function list(...items: Todo[]): readonly Todo[] {
  return Object.freeze(items.map((item) => Object.freeze(item)))
}

const ids = (todos: readonly Todo[]) => todos.map((item) => item.id)

/** A removal record; without neighbours only the index can place it. */
function entry(item: Todo, index: number, afterId: string | null = null, beforeId: string | null = null): RemovedEntry {
  return { todo: item, index, afterId, beforeId }
}

describe('normalizeTitle', () => {
  it('trims the text and collapses inner whitespace runs to one space', () => {
    expect(normalizeTitle('   Купить    молоко  ')).toBe('Купить молоко')
  })

  it('turns tabs, line breaks and non-breaking spaces into single spaces', () => {
    expect(normalizeTitle('\tПозвонить\r\n\nмаме  сегодня\n')).toBe('Позвонить маме сегодня')
  })

  it('returns an empty string for whitespace-only input', () => {
    expect(normalizeTitle('')).toBe('')
    expect(normalizeTitle(' \t\n  ')).toBe('')
  })

  it(`caps the text at ${MAX_TITLE_LENGTH} characters`, () => {
    expect(normalizeTitle('я'.repeat(MAX_TITLE_LENGTH + 50))).toBe('я'.repeat(MAX_TITLE_LENGTH))
  })

  it('does not leave a trailing space when the cut falls right after a word', () => {
    const raw = `${'a'.repeat(MAX_TITLE_LENGTH - 1)} bcd`
    expect(normalizeTitle(raw)).toBe('a'.repeat(MAX_TITLE_LENGTH - 1))
  })

  it('applies the cap after collapsing whitespace, so spaces do not eat the budget', () => {
    const raw = `${'word   '.repeat(40)}`
    const result = normalizeTitle(raw)
    expect(result).toBe(Array.from({ length: 40 }, () => 'word').join(' '))
    expect(result.length).toBeLessThanOrEqual(MAX_TITLE_LENGTH)
  })
})

describe('createTodo', () => {
  it('builds an active task with a normalised title', () => {
    expect(createTodo('  Написать   отчёт ', 'id-1', 1700000000000)).toEqual({
      id: 'id-1',
      title: 'Написать отчёт',
      completed: false,
      createdAt: 1700000000000,
    })
  })
})

describe('filters and stats', () => {
  const todos = list(todo('a'), todo('b', true), todo('c'), todo('d', true), todo('e', true))

  it('matchesFilter follows the filter semantics', () => {
    expect(matchesFilter(todo('x'), 'all')).toBe(true)
    expect(matchesFilter(todo('x', true), 'all')).toBe(true)
    expect(matchesFilter(todo('x'), 'active')).toBe(true)
    expect(matchesFilter(todo('x', true), 'active')).toBe(false)
    expect(matchesFilter(todo('x'), 'completed')).toBe(false)
    expect(matchesFilter(todo('x', true), 'completed')).toBe(true)
  })

  it('filterTodos keeps the original order', () => {
    expect(ids(filterTodos(todos, 'all'))).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(ids(filterTodos(todos, 'active'))).toEqual(['a', 'c'])
    expect(ids(filterTodos(todos, 'completed'))).toEqual(['b', 'd', 'e'])
  })

  it('getStats counts total, active and completed tasks', () => {
    expect(getStats(todos)).toEqual({ total: 5, active: 2, completed: 3 })
    expect(getStats([])).toEqual({ total: 0, active: 0, completed: 0 })
  })
})

describe('applyVisibleOrder', () => {
  it('applies a new order of the whole list', () => {
    const todos = list(todo('a'), todo('b'), todo('c'))
    expect(ids(applyVisibleOrder(todos, ['c', 'a', 'b']))).toEqual(['c', 'a', 'b'])
  })

  it('permutes only the visible subset and leaves hidden tasks in their slots', () => {
    // Active view shows a, c, e; the completed b and d must not move.
    const todos = list(todo('a'), todo('b', true), todo('c'), todo('d', true), todo('e'))
    expect(ids(applyVisibleOrder(todos, ['e', 'a', 'c']))).toEqual(['e', 'b', 'a', 'd', 'c'])
  })

  it('keeps the very same task objects (no copies)', () => {
    const todos = list(todo('a'), todo('b'))
    const next = applyVisibleOrder(todos, ['b', 'a'])
    expect(next[0]).toBe(todos[1])
    expect(next[1]).toBe(todos[0])
  })

  it('returns the original array when the order is unchanged', () => {
    const todos = list(todo('a'), todo('b'), todo('c'))
    expect(applyVisibleOrder(todos, ['a', 'b', 'c'])).toBe(todos)
    expect(applyVisibleOrder(todos, ['a', 'c'])).toBe(todos)
  })

  it('ignores an order with duplicate ids', () => {
    const todos = list(todo('a'), todo('b'), todo('c'))
    expect(applyVisibleOrder(todos, ['b', 'b', 'a'])).toBe(todos)
  })

  it('ignores an order with an unknown id (e.g. a task deleted meanwhile)', () => {
    const todos = list(todo('a'), todo('b'))
    expect(applyVisibleOrder(todos, ['b', 'ghost'])).toBe(todos)
  })

  it('ignores an empty order', () => {
    const todos = list(todo('a'), todo('b'))
    expect(applyVisibleOrder(todos, [])).toBe(todos)
  })
})

describe('collectRemoved', () => {
  it('captures every matching task with its index and neighbours, in list order', () => {
    const todos = list(todo('a', true), todo('b'), todo('c', true), todo('d'))
    expect(collectRemoved(todos, (item) => item.completed)).toEqual([
      { todo: todos[0], index: 0, afterId: null, beforeId: 'b' },
      { todo: todos[2], index: 2, afterId: 'b', beforeId: 'd' },
    ])
  })

  it('marks the ends of the list with null neighbours', () => {
    const todos = list(todo('a'))
    expect(collectRemoved(todos, () => true)).toEqual([{ todo: todos[0], index: 0, afterId: null, beforeId: null }])
  })

  it('returns an empty array when nothing matches', () => {
    expect(collectRemoved(list(todo('a')), (item) => item.completed)).toEqual([])
  })
})

describe('restoreTodos', () => {
  /** Removes the matching tasks the way the app does and returns the new list with the undo batch. */
  function remove(state: readonly Todo[], predicate: (item: Todo) => boolean) {
    return { state: state.filter((item) => !predicate(item)), batch: collectRemoved(state, predicate) }
  }

  it('puts a removed task back between its former neighbours', () => {
    const { state, batch } = remove(list(todo('a'), todo('b'), todo('c')), (item) => item.id === 'b')
    expect(ids(restoreTodos(state, batch))).toEqual(['a', 'b', 'c'])
  })

  it('keeps the task next to its neighbours when a task was added between the deletion and the undo', () => {
    const { state, batch } = remove(list(todo('a'), todo('b'), todo('c')), (item) => item.id === 'b')
    const withNew = [todo('new'), ...state] // new tasks go to the top
    expect(ids(restoreTodos(withNew, batch))).toEqual(['new', 'a', 'b', 'c'])
  })

  it('follows the task that was above it when the list was reordered between the deletion and the undo', () => {
    const { state, batch } = remove(list(todo('a'), todo('b'), todo('c'), todo('d')), (item) => item.id === 'c')
    const reordered = applyVisibleOrder(state, ['d', 'b', 'a'])
    expect(ids(restoreTodos(reordered, batch))).toEqual(['d', 'b', 'c', 'a'])
  })

  it('puts a former first task back above its old neighbour, even below newer tasks', () => {
    const { state, batch } = remove(list(todo('a'), todo('b')), (item) => item.id === 'a')
    expect(ids(restoreTodos([todo('new'), ...state], batch))).toEqual(['new', 'a', 'b'])
  })

  it('uses the task that was below it when the one above is gone', () => {
    const b = todo('b')
    expect(ids(restoreTodos(list(todo('c'), todo('x')), [entry(b, 1, 'a', 'c')]))).toEqual(['b', 'c', 'x'])
  })

  it('falls back to the former index when both neighbours are gone', () => {
    const b = todo('b')
    expect(ids(restoreTodos(list(todo('x'), todo('y')), [entry(b, 1, 'a', 'c')]))).toEqual(['x', 'b', 'y'])
  })

  it('restores several tasks of one batch in place, whatever order the entries come in', () => {
    const original = list(todo('a'), todo('b', true), todo('c', true), todo('d'), todo('e', true))
    const { state, batch } = remove(original, (item) => item.completed)
    expect(ids(restoreTodos(state, [...batch].reverse()))).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  it('clamps an index past the end to the end and a negative index to the start', () => {
    const base = list(todo('a'))
    expect(ids(restoreTodos(base, [entry(todo('z'), 99)]))).toEqual(['a', 'z'])
    expect(ids(restoreTodos(base, [entry(todo('z'), -3)]))).toEqual(['z', 'a'])
  })

  it('skips tasks that already exist again and returns the same array when there is nothing to do', () => {
    const a = todo('a')
    const base = list(a, todo('b'))
    expect(restoreTodos(base, [entry(a, 0)])).toBe(base)
    expect(restoreTodos(base, [])).toBe(base)
  })

  it('does not restore the same task twice when an entry is duplicated', () => {
    const b = todo('b')
    expect(ids(restoreTodos(list(todo('a')), [entry(b, 1), entry(b, 0)]))).toEqual(['b', 'a'])
  })

  it('undoing several batches newest-first reproduces the original order exactly', () => {
    const original = list(todo('a', true), todo('b'), todo('c'), todo('d'), todo('e', true))
    let state: readonly Todo[] = original
    const batches: RemovedEntry[][] = []
    const removeInto = (predicate: (item: Todo) => boolean) => {
      const result = remove(state, predicate)
      batches.push(result.batch)
      state = result.state
    }

    removeInto((item) => item.id === 'b') // [a, c, d, e]
    removeInto((item) => item.id === 'd') // [a, c, e]
    removeInto((item) => item.completed) // [c]
    expect(ids(state)).toEqual(['c'])

    for (const batch of [...batches].reverse()) state = restoreTodos(state, batch)
    expect(state).toEqual(original)
  })

  it('undoing several batches keeps every task next to its neighbours after an add and a reorder', () => {
    let state: readonly Todo[] = list(todo('a'), todo('b'), todo('c', true), todo('d'))
    const batches: RemovedEntry[][] = []
    const removeInto = (predicate: (item: Todo) => boolean) => {
      const result = remove(state, predicate)
      batches.push(result.batch)
      state = result.state
    }

    removeInto((item) => item.id === 'b') // [a, c, d]
    state = [todo('new'), ...state] // [new, a, c, d]
    removeInto((item) => item.completed) // [new, a, d]
    state = applyVisibleOrder(state, ['d', 'new', 'a']) // [d, new, a]

    for (const batch of [...batches].reverse()) state = restoreTodos(state, batch)
    expect(ids(state)).toEqual(['d', 'new', 'a', 'b', 'c'])
  })
})

describe('todosReducer', () => {
  const run = (state: readonly Todo[], action: TodosAction) => todosReducer(state, action)

  describe('add', () => {
    it('puts the new task at the top', () => {
      const next = run(list(todo('a')), { type: 'add', todo: todo('b') })
      expect(ids(next)).toEqual(['b', 'a'])
    })

    it('ignores a task with an empty title or an id that already exists', () => {
      const state = list(todo('a'))
      expect(run(state, { type: 'add', todo: { ...todo('b'), title: '' } })).toBe(state)
      expect(run(state, { type: 'add', todo: todo('a') })).toBe(state)
    })
  })

  describe('toggle', () => {
    it('flips the completed flag of one task only', () => {
      const state = list(todo('a'), todo('b'))
      const next = run(state, { type: 'toggle', id: 'b' })
      expect(next.map((item) => item.completed)).toEqual([false, true])
      expect(next[0]).toBe(state[0])
      expect(run(next, { type: 'toggle', id: 'b' }).map((item) => item.completed)).toEqual([false, false])
    })

    it('returns the same state for an unknown id', () => {
      const state = list(todo('a'))
      expect(run(state, { type: 'toggle', id: 'nope' })).toBe(state)
    })
  })

  describe('edit', () => {
    it('replaces the title with its normalised form', () => {
      const next = run(list(todo('a')), { type: 'edit', id: 'a', title: '  Новый   текст ' })
      expect(next[0]).toMatchObject({ id: 'a', title: 'Новый текст', completed: false })
    })

    it('keeps the completed flag and creation time', () => {
      const original = { ...todo('a', true), createdAt: 42 }
      const next = run(list(original), { type: 'edit', id: 'a', title: 'Другое' })
      expect(next[0]).toEqual({ ...original, title: 'Другое' })
    })

    it('returns the same state for an empty title, an unknown id or an unchanged title', () => {
      const state = list(todo('a'))
      expect(run(state, { type: 'edit', id: 'a', title: '   ' })).toBe(state)
      expect(run(state, { type: 'edit', id: 'nope', title: 'Текст' })).toBe(state)
      expect(run(state, { type: 'edit', id: 'a', title: '  Задача   a ' })).toBe(state)
    })
  })

  describe('remove', () => {
    it('removes the task', () => {
      expect(ids(run(list(todo('a'), todo('b')), { type: 'remove', id: 'a' }))).toEqual(['b'])
    })

    it('returns the same state for an unknown id', () => {
      const state = list(todo('a'))
      expect(run(state, { type: 'remove', id: 'nope' })).toBe(state)
    })
  })

  describe('clearCompleted', () => {
    it('removes every completed task', () => {
      const next = run(list(todo('a', true), todo('b'), todo('c', true)), { type: 'clearCompleted' })
      expect(ids(next)).toEqual(['b'])
    })

    it('returns the same state when nothing is completed', () => {
      const state = list(todo('a'), todo('b'))
      expect(run(state, { type: 'clearCompleted' })).toBe(state)
    })
  })

  it('restore re-inserts removed tasks in place', () => {
    const b = todo('b')
    const next = run(list(todo('a'), todo('c')), { type: 'restore', entries: [entry(b, 1, 'a', 'c')] })
    expect(ids(next)).toEqual(['a', 'b', 'c'])
  })

  it('reorder applies the order of the visible subset', () => {
    const state = list(todo('a'), todo('b', true), todo('c'))
    expect(ids(run(state, { type: 'reorder', orderedIds: ['c', 'a'] }))).toEqual(['c', 'b', 'a'])
    expect(run(state, { type: 'reorder', orderedIds: ['a', 'c'] })).toBe(state)
  })

  it('replace swaps the whole list (used for sync from another tab)', () => {
    const incoming = list(todo('x'))
    expect(run(list(todo('a')), { type: 'replace', todos: incoming })).toBe(incoming)
  })

  it('returns the same state for an unknown action', () => {
    const state = list(todo('a'))
    expect(run(state, { type: 'unknown' } as unknown as TodosAction)).toBe(state)
  })
})
