import { createRef } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Reorder } from 'motion/react'
import { describe, expect, it, vi } from 'vitest'
import { MAX_TITLE_LENGTH } from '../lib/todos'
import type { Todo } from '../types'
import { TodoItem } from './TodoItem'

const makeTodo = (overrides: Partial<Todo> = {}): Todo => ({
  id: 't1',
  title: 'Купить молоко',
  completed: false,
  createdAt: 1,
  ...overrides,
})

function setup(todo = makeTodo()) {
  const user = userEvent.setup()
  const callbacks = { onToggle: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(), onGrabKey: vi.fn() }
  const dragBounds = createRef<HTMLUListElement>()
  const ui = (item: Todo) => (
    <Reorder.Group ref={dragBounds} as="ul" values={[item.id]} onReorder={() => {}}>
      <TodoItem todo={item} {...callbacks} dragBounds={dragBounds} />
    </Reorder.Group>
  )
  const view = render(ui(todo))
  const rerender = (item: Todo) => view.rerender(ui(item))
  return { user, rerender, ...callbacks }
}

const item = () => screen.getByRole('listitem')
const editField = () => screen.getByRole('textbox', { name: 'Изменить задачу' })
const startEditing = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole('button', { name: /^Редактировать:/ }))

describe('TodoItem', () => {
  it('says in the row label whether the task is done', () => {
    const { rerender } = setup()
    expect(item()).toHaveAccessibleName('Купить молоко')
    rerender(makeTodo({ completed: true }))
    expect(item()).toHaveAccessibleName('Купить молоко, выполнена')
    // The checkbox keeps the bare title: its own state says whether it is ticked.
    expect(screen.getByRole('checkbox')).toHaveAccessibleName('Купить молоко')
  })

  describe('editing', () => {
    it('edits in a one-row text area that keeps the length limit and puts the caret at the end', async () => {
      const { user } = setup()
      await startEditing(user)
      const field = editField()
      expect(field.tagName).toBe('TEXTAREA')
      expect(field).toHaveAttribute('rows', '1')
      expect(field).toHaveAttribute('maxlength', String(MAX_TITLE_LENGTH))
      expect(field).toHaveFocus()
      expect((field as HTMLTextAreaElement).selectionStart).toBe('Купить молоко'.length)
    })

    it('saves with Enter, and with Shift+Enter too, without adding a line break', async () => {
      const { user, onEdit } = setup()
      await startEditing(user)
      await user.type(editField(), ' и хлеб{Shift>}{Enter}{/Shift}')
      expect(onEdit).toHaveBeenCalledExactlyOnceWith('t1', 'Купить молоко и хлеб')
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
      await waitFor(() => expect(item()).toHaveFocus())

      await startEditing(user)
      await user.type(editField(), '!{Enter}')
      expect(onEdit).toHaveBeenLastCalledWith('t1', 'Купить молоко!')
    })

    it('cancels with Escape and saves on blur', async () => {
      const { user, onEdit } = setup()
      await startEditing(user)
      await user.type(editField(), ' и хлеб{Escape}')
      expect(onEdit).not.toHaveBeenCalled()
      // The focus goes back to the row on the next frame.
      await waitFor(() => expect(item()).toHaveFocus())

      await startEditing(user)
      await user.type(editField(), ' и сыр')
      act(() => editField().blur())
      expect(onEdit).toHaveBeenCalledExactlyOnceWith('t1', 'Купить молоко и сыр')
    })

    it('does not write the old title back over a rename made elsewhere while the editor sat untouched', async () => {
      const { user, rerender, onEdit } = setup()
      await startEditing(user)
      // Another tab renames the task; this tab's open editor still holds the old text.
      rerender(makeTodo({ title: 'Купить кефир' }))
      act(() => editField().blur())
      expect(onEdit).not.toHaveBeenCalled()
      expect(screen.getByText('Купить кефир')).toBeInTheDocument()
    })

    it('keeps the editor open when a double-click lands next to the save button', async () => {
      const { user } = setup()
      await startEditing(user)
      const actions = screen.getByRole('button', { name: 'Сохранить изменения' }).parentElement!
      // The pointer press beside the button must not take focus from the field (which would save and close).
      expect(fireEvent.pointerDown(actions)).toBe(false)
      expect(editField()).toHaveFocus()
    })
  })

  it('ignores the second click of a double-click on the delete button', () => {
    const { onDelete } = setup()
    const button = screen.getByRole('button', { name: 'Удалить: Купить молоко' })
    fireEvent.click(button, { detail: 1 })
    fireEvent.click(button, { detail: 2 })
    expect(onDelete).toHaveBeenCalledExactlyOnceWith('t1')
    // Keyboard activation has no click count.
    fireEvent.click(button, { detail: 0 })
    expect(onDelete).toHaveBeenCalledTimes(2)
  })

  describe('keyboard move keys', () => {
    it('reports Space and Escape on the row, and the row losing focus', async () => {
      const { user, onGrabKey } = setup()
      act(() => item().focus())
      await user.keyboard(' ')
      expect(onGrabKey).toHaveBeenLastCalledWith('t1', 'space')
      await user.keyboard('{Escape}')
      expect(onGrabKey).toHaveBeenLastCalledWith('t1', 'escape')
      act(() => item().blur())
      expect(onGrabKey).toHaveBeenLastCalledWith('t1', 'blur')
      expect(onGrabKey).toHaveBeenCalledTimes(3)
    })

    it('leaves keys and blurs of the controls inside the row alone', async () => {
      const { user, onGrabKey } = setup()
      act(() => screen.getByRole('checkbox').focus())
      await user.keyboard('{Escape}')
      act(() => screen.getByRole('checkbox').blur())
      await startEditing(user)
      await user.type(editField(), '  {Escape}')
      expect(onGrabKey).not.toHaveBeenCalled()
    })
  })
})
