import { act, createEvent, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createElement, memo, useState, type ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { Todo } from '../types'
import { TodoList } from './TodoList'

/** Renders per row, counted through a memo wrapper: it re-renders only when TodoList passes new props. */
const renders = vi.hoisted(() => new Map<string, number>())

vi.mock('./TodoItem', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./TodoItem')>()
  const CountedTodoItem = memo((props: ComponentProps<typeof actual.TodoItem>) => {
    renders.set(props.todo.id, (renders.get(props.todo.id) ?? 0) + 1)
    return createElement(actual.TodoItem, props)
  })
  return { ...actual, TodoItem: CountedTodoItem }
})

const todo = (id: string, completed = false): Todo => ({ id, title: id.toUpperCase(), completed, createdAt: 1 })

type Props = ComponentProps<typeof TodoList>

/** Owns the order like App does, so motion's keyboard moves really reorder the rows. */
function Harness({ initial, ...callbacks }: Partial<Props> & { initial: Todo[] }) {
  const [todos, setTodos] = useState(initial)
  return (
    <TodoList
      todos={todos}
      onToggle={() => {}}
      onEdit={() => {}}
      onDelete={() => {}}
      {...callbacks}
      onReorder={(ids) => {
        callbacks.onReorder?.(ids)
        setTodos((current) => ids.map((id) => current.find((item) => item.id === id)!))
      }}
    />
  )
}

function setup(props: Partial<Props> = {}, initial = [todo('a'), todo('b'), todo('c')]) {
  const user = userEvent.setup()
  const onKeyboardMove = vi.fn()
  const onReorder = vi.fn()
  render(<Harness initial={initial} onKeyboardMove={onKeyboardMove} onReorder={onReorder} {...props} />)
  return { user, onKeyboardMove, onReorder }
}

const row = (title: string) => screen.getByRole('listitem', { name: new RegExp(`^${title}(, выполнена)?$`) })
const titles = () => screen.getAllByRole('listitem').map((item) => item.getAttribute('data-todo-id'))
const focusRow = (title: string) => act(() => row(title).focus())

describe('TodoList', () => {
  describe('focus after a row leaves', () => {
    it('passes the next row (or the previous one for the last row) with a toggle', async () => {
      const onToggle = vi.fn()
      const { user } = setup({ onToggle })
      await user.click(within(row('B')).getByRole('checkbox'))
      expect(onToggle).toHaveBeenLastCalledWith('b', 'c')
      await user.click(within(row('C')).getByRole('checkbox'))
      expect(onToggle).toHaveBeenLastCalledWith('c', 'b')
    })

    it('passes the next row with a deletion', async () => {
      const onDelete = vi.fn()
      const { user } = setup({ onDelete })
      await user.click(screen.getByRole('button', { name: 'Удалить: A' }))
      expect(onDelete).toHaveBeenLastCalledWith('a', 'b')
    })

    it('passes null when there is no other row', async () => {
      const onToggle = vi.fn()
      const { user } = setup({ onToggle }, [todo('a')])
      await user.click(screen.getByRole('checkbox', { name: 'A' }))
      expect(onToggle).toHaveBeenLastCalledWith('a', null)
    })
  })

  it('re-renders only the rows whose task changed, even when the parent passes new callbacks', () => {
    renders.clear()
    const a = todo('a')
    const props = { onEdit: () => {}, onReorder: () => {} }
    const { rerender } = render(
      <TodoList todos={[a, todo('b')]} onToggle={() => {}} onDelete={() => {}} {...props} />,
    )
    rerender(<TodoList todos={[a, todo('b', true)]} onToggle={() => {}} onDelete={() => {}} {...props} />)
    expect(renders.get('a')).toBe(1)
    expect(renders.get('b')).toBe(2)
  })

  describe('keyboard moves', () => {
    it('reports grab, every move and the drop with the 1-based position', async () => {
      const { user, onKeyboardMove, onReorder } = setup()
      focusRow('A')
      await user.keyboard(' ')
      expect(onKeyboardMove).toHaveBeenLastCalledWith('grab', 'a', 1, 3)
      await user.keyboard('{ArrowDown}')
      expect(onReorder).toHaveBeenLastCalledWith(['b', 'a', 'c'])
      expect(onKeyboardMove).toHaveBeenLastCalledWith('move', 'a', 2, 3)
      await user.keyboard('{ArrowDown}')
      expect(onKeyboardMove).toHaveBeenLastCalledWith('move', 'a', 3, 3)
      await user.keyboard(' ')
      expect(onKeyboardMove).toHaveBeenLastCalledWith('drop', 'a', 3, 3)
      expect(titles()).toEqual(['b', 'c', 'a'])
      expect(onKeyboardMove).toHaveBeenCalledTimes(4)

      // Once dropped, arrows move focus again instead of the task.
      await user.keyboard('{ArrowUp}')
      expect(row('C')).toHaveFocus()
      expect(onKeyboardMove).toHaveBeenCalledTimes(4)
    })

    it('reports a cancel with Escape, and not the move that restores the order', async () => {
      const { user, onKeyboardMove } = setup()
      focusRow('C')
      await user.keyboard(' {ArrowUp}{ArrowUp}')
      expect(titles()).toEqual(['c', 'a', 'b'])
      onKeyboardMove.mockClear()
      await user.keyboard('{Escape}')
      expect(titles()).toEqual(['a', 'b', 'c'])
      expect(onKeyboardMove).toHaveBeenCalledExactlyOnceWith('cancel', 'c', 1, 3)
    })

    it('drops the grab silently when focus leaves the row', async () => {
      const { user, onKeyboardMove } = setup()
      focusRow('A')
      await user.keyboard(' ')
      act(() => within(row('A')).getByRole('checkbox').focus())
      focusRow('A')
      onKeyboardMove.mockClear()
      // A fresh grab, not a drop: motion dropped the row on blur too.
      await user.keyboard(' ')
      expect(onKeyboardMove).toHaveBeenCalledExactlyOnceWith('grab', 'a', 1, 3)
      await user.keyboard('{ArrowDown}')
      expect(onKeyboardMove).toHaveBeenLastCalledWith('move', 'a', 2, 3)
    })

    it('ignores Space with a modifier, a held key, and keys from the controls inside the row', async () => {
      const { user, onKeyboardMove } = setup()
      focusRow('A')
      await user.keyboard('{Control>} {/Control}')
      const repeated = createEvent.keyDown(row('A'), { key: ' ', repeat: true })
      fireEvent(row('A'), repeated)
      act(() => within(row('A')).getByRole('checkbox').focus())
      await user.keyboard(' ')
      expect(onKeyboardMove).not.toHaveBeenCalled()
    })

  })

  it('tells screen readers how to move between, edit, delete and reorder tasks', () => {
    setup()
    const description = row('A').getAttribute('aria-describedby')!
    const hint = document.getElementById(description)!
    expect(hint).toHaveClass('visually-hidden')
    expect(hint).toHaveTextContent(/Стрелки вверх и вниз — переход между задачами/)
    expect(hint).toHaveTextContent(/Пробел — взять задачу/)
  })
})
