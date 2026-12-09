import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import App from './App'
import { toLocalDateString } from './lib/format'
import { THEME_STORAGE_KEY, TODOS_STORAGE_KEY } from './lib/storage'
import { installMatchMedia } from './test/matchMedia'
import { makeTodos, readSaved, seedTodos, storageEventFromAnotherTab } from './test/storage'

type User = ReturnType<typeof userEvent.setup>

function renderApp() {
  const user = userEvent.setup()
  const view = render(<App />)
  return { user, ...view }
}

const newTaskInput = () => screen.getByRole('textbox', { name: 'Новая задача' })
const addButton = () => screen.getByRole('button', { name: 'Добавить' })
const list = () => screen.getByRole('list', { name: 'Задачи' })
const rows = () => within(list()).queryAllByRole('listitem')
/** A row by its task text; a completed row is announced as «text, выполнена». */
const row = (title: string) =>
  within(list()).getByRole('listitem', { name: (name) => name === title || name === `${title}, выполнена` })
const titles = () => rows().map((item) => item.getAttribute('aria-label')?.replace(/, выполнена$/, ''))
const checkbox = (title: string) => within(row(title)).getByRole('checkbox')
const status = () => screen.getByRole('status')
const toastMessage = () => screen.queryByText(/^(Задача удалена|Удалено задач: \d+)$/)
const undoButton = () => screen.getByRole('button', { name: 'Отменить' })
/** A filter tab; its accessible name is «label: count» (the colon is for screen readers only). */
const filterButton = (label: string, count?: number) =>
  screen.getByRole('button', { name: new RegExp(count === undefined ? `^${label}:` : `^${label}:\\s*${count}$`) })

async function addTodos(user: User, ...items: string[]) {
  for (const item of items) await user.type(newTaskInput(), `${item}{Enter}`)
}

/** Rows leave with an exit animation; wait until AnimatePresence has removed them. */
async function expectTitles(expected: string[]) {
  await waitFor(() => expect(titles()).toEqual(expected))
}

function focusRow(title: string) {
  act(() => row(title).focus())
}

/**
 * Fake timeouts that run on their own, plus a matching user. Only timeouts: once requestAnimationFrame has been
 * faked, jsdom's real one never fires again in this file, and the focus moves of later tests depend on it.
 */
function installFakeTimeouts() {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] })
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
}

describe('App', () => {
  describe('first visit', () => {
    it('shows the heading, today’s date and an inviting empty state', () => {
      renderApp()
      expect(screen.getByRole('heading', { level: 1, name: 'Мои задачи' })).toBeInTheDocument()
      expect(document.querySelector('time')).toHaveAttribute('datetime', toLocalDateString(new Date()))
      expect(screen.getByText('Список пуст')).toBeInTheDocument()
      expect(screen.getByText(/сохранится даже после перезагрузки/)).toBeInTheDocument()
      expect(screen.getByText('Начните с первой задачи')).toBeInTheDocument()
      expect(screen.getByRole('img', { name: 'Задач пока нет' })).toBeInTheDocument()
    })

    it('hides the filters, the footer and the hints while there are no tasks', () => {
      renderApp()
      expect(screen.queryByRole('group', { name: 'Показать задачи' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Очистить выполненные' })).not.toBeInTheDocument()
      expect(screen.queryByText('Двойной клик — изменить')).not.toBeInTheDocument()
      expect(rows()).toHaveLength(0)
    })
  })

  describe('adding tasks', () => {
    it('adds a task with Enter, clears the field and keeps the focus in it', async () => {
      const { user } = renderApp()
      await addTodos(user, 'Купить молоко')

      expect(titles()).toEqual(['Купить молоко'])
      expect(newTaskInput()).toHaveValue('')
      expect(newTaskInput()).toHaveFocus()
      expect(screen.queryByText('Список пуст')).not.toBeInTheDocument()
      expect(status()).toHaveTextContent('Задача добавлена')
    })

    it('adds a task with the «Добавить» button', async () => {
      const { user } = renderApp()
      await user.type(newTaskInput(), 'Позвонить маме')
      await user.click(addButton())
      expect(titles()).toEqual(['Позвонить маме'])
      expect(newTaskInput()).toHaveValue('')
    })

    it('puts new tasks at the top of the list', async () => {
      const { user } = renderApp()
      await addTodos(user, 'Первая', 'Вторая', 'Третья')
      expect(titles()).toEqual(['Третья', 'Вторая', 'Первая'])
    })

    it('trims the text and collapses repeated spaces', async () => {
      const { user } = renderApp()
      await addTodos(user, '   Купить    хлеб   ')
      expect(titles()).toEqual(['Купить хлеб'])
      expect(readSaved()?.todos[0]?.title).toBe('Купить хлеб')
    })

    it('does not add empty or whitespace-only tasks', async () => {
      const { user } = renderApp()
      expect(addButton()).toBeDisabled()

      await user.type(newTaskInput(), '     ')
      expect(addButton()).toBeDisabled()
      await user.keyboard('{Enter}')

      expect(rows()).toHaveLength(0)
      expect(readSaved()).toBeNull()
    })

    it('enables the button as soon as there is real text', async () => {
      const { user } = renderApp()
      await user.type(newTaskInput(), '  a')
      expect(addButton()).toBeEnabled()
    })

    it('limits the text to 200 characters and shows a counter near the limit', async () => {
      const { user } = renderApp()
      expect(newTaskInput()).toHaveAttribute('maxLength', '200')
      await user.click(newTaskInput())
      await user.paste('ы'.repeat(150))
      expect(screen.queryByText('150/200')).not.toBeInTheDocument()
      await user.paste('ы'.repeat(20))
      expect(screen.getByText('170/200')).toBeInTheDocument()
      expect(newTaskInput()).toHaveAccessibleDescription('170/200')
    })

    it('updates the counters, the status line and the progress ring', async () => {
      const { user } = renderApp()
      await addTodos(user, 'A', 'B', 'C')
      expect(screen.getByText('Выполнено 0 из 3')).toBeInTheDocument()
      expect(screen.getByRole('img', { name: 'Выполнено 0%' })).toBeInTheDocument()
      expect(screen.getByText('Осталось 3 задачи')).toBeInTheDocument()
      expect(filterButton('Все', 3)).toBeInTheDocument()
    })
  })

  describe('completing tasks', () => {
    it('marks a task as done and back', async () => {
      seedTodos({ title: 'A' }, { title: 'B' })
      const { user } = renderApp()

      await user.click(checkbox('A'))
      expect(checkbox('A')).toBeChecked()
      expect(row('A')).toHaveAttribute('data-completed', 'true')
      expect(screen.getByText('Выполнено 1 из 2')).toBeInTheDocument()
      expect(screen.getByRole('img', { name: 'Выполнено 50%' })).toBeInTheDocument()
      expect(screen.getByText('Осталась 1 задача')).toBeInTheDocument()
      expect(readSaved()?.todos.map((todo) => todo.completed)).toEqual([true, false])

      await user.click(checkbox('A'))
      expect(checkbox('A')).not.toBeChecked()
      expect(row('A')).not.toHaveAttribute('data-completed')
      expect(screen.getByText('Осталось 2 задачи')).toBeInTheDocument()
    })

    it('toggles with Space on the focused checkbox', async () => {
      seedTodos({ title: 'A' })
      const { user } = renderApp()
      act(() => checkbox('A').focus())
      await user.keyboard(' ')
      expect(checkbox('A')).toBeChecked()
    })

    it('uses the right Russian plural in the footer', async () => {
      seedTodos(...['1', '2', '3', '4', '5'].map((title) => ({ title })))
      const { user } = renderApp()
      expect(screen.getByText('Осталось 5 задач')).toBeInTheDocument()
      for (const title of ['1', '2', '3', '4']) await user.click(checkbox(title))
      expect(screen.getByText('Осталась 1 задача')).toBeInTheDocument()
      await user.click(checkbox('5'))
      expect(screen.getByText('Активных задач нет')).toBeInTheDocument()
    })

    it('celebrates when the last active task is completed', async () => {
      seedTodos({ title: 'A', completed: true }, { title: 'B' })
      const { user, container } = renderApp()
      const confettiAnchor = container.querySelector('header')!.nextElementSibling!
      expect(confettiAnchor.childElementCount).toBe(0)

      await user.click(checkbox('B'))

      expect(screen.getByText('Все задачи выполнены — отличная работа!')).toBeInTheDocument()
      expect(screen.getByRole('img', { name: 'Выполнено 100%' })).toBeInTheDocument()
      expect(status()).toHaveTextContent('Все задачи выполнены!')
      expect(confettiAnchor.querySelectorAll('span > span').length).toBeGreaterThan(0)
    })

    it('removes the confetti once the burst is over, so it cannot widen the page', async () => {
      const user = installFakeTimeouts()
      seedTodos({ title: 'A' })
      const { container } = render(<App />)
      const confettiAnchor = container.querySelector('header')!.nextElementSibling!
      await user.click(checkbox('A'))
      expect(confettiAnchor.childElementCount).toBe(1)

      act(() => vi.advanceTimersByTime(1500))
      expect(confettiAnchor.childElementCount).toBe(0)
    })

    it('does not celebrate on page load when everything is already done', () => {
      seedTodos({ title: 'A', completed: true })
      const { container } = renderApp()
      expect(screen.getByText('Все задачи выполнены — отличная работа!')).toBeInTheDocument()
      expect(container.querySelector('header')!.nextElementSibling!.childElementCount).toBe(0)
    })

    it('skips the confetti for users who prefer reduced motion', async () => {
      installMatchMedia({ '(prefers-reduced-motion: reduce)': true })
      seedTodos({ title: 'A' })
      const { user, container } = renderApp()
      await user.click(checkbox('A'))
      expect(status()).toHaveTextContent('Все задачи выполнены!')
      expect(container.querySelector('header')!.nextElementSibling!.childElementCount).toBe(0)
    })
  })

  describe('editing tasks', () => {
    it('opens an edit field on double-click with the caret at the end', async () => {
      seedTodos({ title: 'Купить молоко' })
      const { user } = renderApp()
      await user.dblClick(screen.getByText('Купить молоко'))

      const field = screen.getByRole('textbox', { name: 'Изменить задачу' })
      expect(field).toHaveValue('Купить молоко')
      expect(field).toHaveFocus()
      expect((field as HTMLInputElement).selectionStart).toBe('Купить молоко'.length)
      expect(field).toHaveAttribute('maxLength', '200')
    })

    it('saves with Enter (normalised), persists and returns the focus to the row', async () => {
      seedTodos({ title: 'Купить молоко' })
      const { user } = renderApp()
      await user.dblClick(screen.getByText('Купить молоко'))
      const field = screen.getByRole('textbox', { name: 'Изменить задачу' })
      await user.clear(field)
      await user.type(field, '  Купить   кефир {Enter}')

      expect(titles()).toEqual(['Купить кефир'])
      expect(screen.queryByRole('textbox', { name: 'Изменить задачу' })).not.toBeInTheDocument()
      expect(readSaved()?.todos[0]?.title).toBe('Купить кефир')
      await waitFor(() => expect(row('Купить кефир')).toHaveFocus())
    })

    it('cancels with Escape', async () => {
      seedTodos({ title: 'Купить молоко' })
      const { user } = renderApp()
      await user.dblClick(screen.getByText('Купить молоко'))
      await user.type(screen.getByRole('textbox', { name: 'Изменить задачу' }), ' и хлеб{Escape}')

      expect(titles()).toEqual(['Купить молоко'])
      expect(screen.queryByRole('textbox', { name: 'Изменить задачу' })).not.toBeInTheDocument()
      await waitFor(() => expect(row('Купить молоко')).toHaveFocus())
    })

    it('cancels instead of deleting when the text is emptied', async () => {
      seedTodos({ title: 'Купить молоко' })
      const { user } = renderApp()
      await user.dblClick(screen.getByText('Купить молоко'))
      const field = screen.getByRole('textbox', { name: 'Изменить задачу' })
      await user.clear(field)
      await user.type(field, '   {Enter}')

      expect(titles()).toEqual(['Купить молоко'])
      expect(readSaved()?.todos).toHaveLength(1)
    })

    it('saves when the field loses focus', async () => {
      seedTodos({ title: 'Старое' })
      const { user } = renderApp()
      await user.dblClick(screen.getByText('Старое'))
      const field = screen.getByRole('textbox', { name: 'Изменить задачу' })
      await user.clear(field)
      await user.type(field, 'Новое')
      await user.click(screen.getByRole('heading', { name: 'Мои задачи' }))

      expect(titles()).toEqual(['Новое'])
    })

    it('opens with the pencil button and saves with the check button', async () => {
      seedTodos({ title: 'Старое' })
      const { user } = renderApp()
      await user.click(screen.getByRole('button', { name: 'Редактировать: Старое' }))

      const field = screen.getByRole('textbox', { name: 'Изменить задачу' })
      expect(field).toHaveFocus()
      expect(screen.queryByRole('button', { name: 'Удалить: Старое' })).not.toBeInTheDocument()
      await user.clear(field)
      await user.type(field, 'Новое')
      await user.click(screen.getByRole('button', { name: 'Сохранить изменения' }))

      expect(titles()).toEqual(['Новое'])
      expect(screen.queryByRole('textbox', { name: 'Изменить задачу' })).not.toBeInTheDocument()
    })

    it('opens with Enter on a focused row', async () => {
      seedTodos({ title: 'Старое' })
      const { user } = renderApp()
      focusRow('Старое')
      await user.keyboard('{Enter}')
      expect(screen.getByRole('textbox', { name: 'Изменить задачу' })).toHaveFocus()
    })

    it('does not delete the task when Backspace/Delete are pressed inside the edit field', async () => {
      seedTodos({ title: 'Старое' })
      const { user } = renderApp()
      await user.dblClick(screen.getByText('Старое'))
      await user.keyboard('{Backspace}{Backspace}{Delete}')
      expect(screen.getByRole('textbox', { name: 'Изменить задачу' })).toHaveValue('Стар')
      expect(rows()).toHaveLength(1)
    })

    it('keeps the completed state when the text changes', async () => {
      seedTodos({ title: 'Готово', completed: true })
      const { user } = renderApp()
      await user.dblClick(screen.getByText('Готово'))
      await user.type(screen.getByRole('textbox', { name: 'Изменить задачу' }), '!{Enter}')
      expect(checkbox('Готово!')).toBeChecked()
    })
  })

  describe('deleting tasks and undo', () => {
    it('deletes a task with the trash button and offers to undo', async () => {
      seedTodos({ title: 'A' }, { title: 'B' }, { title: 'C' })
      const { user } = renderApp()

      await user.click(screen.getByRole('button', { name: 'Удалить: B' }))

      await expectTitles(['A', 'C'])
      expect(toastMessage()).toHaveTextContent('Задача удалена')
      expect(readSaved()?.todos.map((todo) => todo.title)).toEqual(['A', 'C'])
      expect(status()).toHaveTextContent('Задача удалена')
    })

    it('undo puts the task back in its place with its state', async () => {
      seedTodos({ title: 'A' }, { title: 'B', completed: true }, { title: 'C' })
      const { user } = renderApp()
      await user.click(screen.getByRole('button', { name: 'Удалить: B' }))
      await expectTitles(['A', 'C'])

      await user.click(undoButton())

      expect(titles()).toEqual(['A', 'B', 'C'])
      expect(checkbox('B')).toBeChecked()
      await waitFor(() => expect(toastMessage()).not.toBeInTheDocument())
      expect(readSaved()?.todos.map((todo) => todo.title)).toEqual(['A', 'B', 'C'])
      expect(status()).toHaveTextContent('Удаление отменено')
    })

    it('collects deletions made while the toast is open and undoes them all in order', async () => {
      seedTodos({ title: 'A' }, { title: 'B' }, { title: 'C' }, { title: 'D' })
      const { user } = renderApp()
      await user.click(screen.getByRole('button', { name: 'Удалить: B' }))
      await user.click(screen.getByRole('button', { name: 'Удалить: D' }))
      await user.click(screen.getByRole('button', { name: 'Удалить: A' }))
      await expectTitles(['C'])
      expect(toastMessage()).toHaveTextContent('Удалено задач: 3')

      await user.click(undoButton())
      expect(titles()).toEqual(['A', 'B', 'C', 'D'])
    })

    it('undoes with Ctrl+Z while the toast is visible', async () => {
      seedTodos({ title: 'A' }, { title: 'B' })
      const { user } = renderApp()
      await user.click(screen.getByRole('button', { name: 'Удалить: A' }))
      await expectTitles(['B'])

      await user.click(screen.getByRole('heading', { name: 'Мои задачи' }))
      await user.keyboard('{Control>}z{/Control}')
      expect(titles()).toEqual(['A', 'B'])
    })

    it('undoes with Ctrl+Z right after ticking a checkbox (a checkbox is not a text field)', async () => {
      seedTodos({ title: 'A' }, { title: 'B' })
      const { user } = renderApp()
      await user.click(screen.getByRole('button', { name: 'Удалить: A' }))
      await expectTitles(['B'])
      await user.click(checkbox('B'))
      expect(checkbox('B')).toHaveFocus()

      await user.keyboard('{Control>}z{/Control}')
      expect(titles()).toEqual(['A', 'B'])
    })

    it('leaves Ctrl+Z to the new-task field while there is text in it', async () => {
      seedTodos({ title: 'A' }, { title: 'B' })
      const { user } = renderApp()
      await user.click(screen.getByRole('button', { name: 'Удалить: A' }))
      await expectTitles(['B'])

      await user.type(newTaskInput(), 'черновик')
      await user.keyboard('{Control>}z{/Control}')
      expect(titles()).toEqual(['B'])
    })

    it('undoes with Ctrl+Z from the empty new-task field the focus moves to after the last row', async () => {
      seedTodos({ title: 'A' })
      const { user } = renderApp()
      focusRow('A')
      await user.keyboard('{Delete}')
      await expectTitles([])
      await waitFor(() => expect(newTaskInput()).toHaveFocus())

      await user.keyboard('{Control>}z{/Control}')
      expect(titles()).toEqual(['A'])
    })

    it('puts the task back next to its neighbours even if a task was added meanwhile', async () => {
      seedTodos({ title: 'A' }, { title: 'B' }, { title: 'C' })
      const { user } = renderApp()
      await user.click(screen.getByRole('button', { name: 'Удалить: B' }))
      await addTodos(user, 'Новая')
      await expectTitles(['Новая', 'A', 'C'])

      await user.click(undoButton())
      expect(titles()).toEqual(['Новая', 'A', 'B', 'C'])
    })

    it('moves the focus from the toast to the restored task, not to <body>', async () => {
      seedTodos({ title: 'A' }, { title: 'B' }, { title: 'C' })
      const { user } = renderApp()
      await user.click(screen.getByRole('button', { name: 'Удалить: B' }))
      await expectTitles(['A', 'C'])
      // Let the delete's own focus hand-off (one frame later) land first, so it cannot steal the focus back.
      await waitFor(() => expect(row('C')).toHaveFocus())

      act(() => undoButton().focus())
      await user.keyboard('{Enter}')
      expect(titles()).toEqual(['A', 'B', 'C'])
      await waitFor(() => expect(row('B')).toHaveFocus())
    })

    it('leaves the focus alone when undoing with Ctrl+Z from elsewhere', async () => {
      seedTodos({ title: 'A' }, { title: 'B' })
      const { user } = renderApp()
      await user.click(screen.getByRole('button', { name: 'Удалить: A' }))
      await expectTitles(['B'])
      await waitFor(() => expect(row('B')).toHaveFocus())
      act(() => checkbox('B').focus())

      await user.keyboard('{Control>}z{/Control}')
      expect(titles()).toEqual(['A', 'B'])
      await new Promise((resolve) => requestAnimationFrame(resolve))
      expect(checkbox('B')).toHaveFocus()
    })

    it('names the undo shortcut of the platform, and leaves it out on touch screens', async () => {
      seedTodos({ title: 'A' }, { title: 'B' }, { title: 'C' })
      const { user } = renderApp()
      await user.click(screen.getByRole('button', { name: 'Удалить: A' }))
      expect(status()).toHaveTextContent('Задача удалена. Чтобы отменить, нажмите Ctrl+Z')

      vi.spyOn(Navigator.prototype, 'platform', 'get').mockReturnValue('MacIntel')
      await user.click(screen.getByRole('button', { name: 'Удалить: B' }))
      expect(status()).toHaveTextContent('Задача удалена. Чтобы отменить, нажмите ⌘Z')

      installMatchMedia({ '(pointer: coarse)': true })
      await user.click(screen.getByRole('button', { name: 'Удалить: C' }))
      expect(status().textContent).toBe('Задача удалена.')
    })

    it('deletes the focused row with Delete and moves the focus to the next row', async () => {
      seedTodos({ title: 'A' }, { title: 'B' }, { title: 'C' })
      const { user } = renderApp()
      focusRow('B')
      await user.keyboard('{Delete}')
      await expectTitles(['A', 'C'])
      await waitFor(() => expect(row('C')).toHaveFocus())
    })

    it('deletes the focused last row with Backspace and moves the focus to the previous row', async () => {
      seedTodos({ title: 'A' }, { title: 'B' })
      const { user } = renderApp()
      focusRow('B')
      await user.keyboard('{Backspace}')
      await expectTitles(['A'])
      await waitFor(() => expect(row('A')).toHaveFocus())
    })

    it('moves the focus to the new-task field when the only task is deleted from the keyboard', async () => {
      seedTodos({ title: 'A' })
      const { user } = renderApp()
      focusRow('A')
      await user.keyboard('{Delete}')
      await expectTitles([])
      await waitFor(() => expect(newTaskInput()).toHaveFocus())
      expect(screen.getByText('Список пуст')).toBeInTheDocument()
    })

    it('makes the deletion final once the toast expires', async () => {
      const user = installFakeTimeouts()
      seedTodos({ title: 'A' }, { title: 'B' })
      render(<App />)
      await user.click(screen.getByRole('button', { name: 'Удалить: A' }))
      expect(toastMessage()).toBeInTheDocument()

      act(() => vi.advanceTimersByTime(6500))
      await waitFor(() => expect(toastMessage()).not.toBeInTheDocument())

      await user.keyboard('{Control>}z{/Control}')
      expect(titles()).toEqual(['B'])
    })
  })

  describe('clearing completed tasks', () => {
    it('is disabled until something is completed', async () => {
      seedTodos({ title: 'A' })
      const { user } = renderApp()
      const clear = screen.getByRole('button', { name: 'Очистить выполненные' })
      expect(clear).toBeDisabled()
      await user.click(checkbox('A'))
      expect(clear).toBeEnabled()
    })

    it('removes every completed task and can be undone in place', async () => {
      seedTodos(
        { title: 'A', completed: true },
        { title: 'B' },
        { title: 'C', completed: true },
        { title: 'D' },
      )
      const { user } = renderApp()
      await user.click(screen.getByRole('button', { name: 'Очистить выполненные' }))

      await expectTitles(['B', 'D'])
      expect(toastMessage()).toHaveTextContent('Удалено задач: 2')
      expect(status()).toHaveTextContent('Удалено выполненных задач: 2')
      expect(screen.getByRole('button', { name: 'Очистить выполненные' })).toBeDisabled()

      await user.click(undoButton())
      expect(titles()).toEqual(['A', 'B', 'C', 'D'])
      expect(rows().map((item) => item.hasAttribute('data-completed'))).toEqual([true, false, true, false])
    })

    it('moves the focus to the first remaining task when the button had it', async () => {
      seedTodos({ title: 'A', completed: true }, { title: 'B' }, { title: 'C', completed: true }, { title: 'D' })
      const { user } = renderApp()
      act(() => screen.getByRole('button', { name: 'Очистить выполненные' }).focus())
      await user.keyboard('{Enter}')

      await expectTitles(['B', 'D'])
      await waitFor(() => expect(row('B')).toHaveFocus())
    })

    it('moves the focus to the new-task field when nothing is left to show', async () => {
      seedTodos({ title: 'A', completed: true }, { title: 'B', completed: true })
      const { user } = renderApp()
      act(() => screen.getByRole('button', { name: 'Очистить выполненные' }).focus())
      await user.keyboard('{Enter}')

      await expectTitles([])
      await waitFor(() => expect(newTaskInput()).toHaveFocus())
    })

    it('undoes a mix of single deletions and a clear in one go, restoring the exact order', async () => {
      seedTodos(
        { title: 'A', completed: true },
        { title: 'B' },
        { title: 'C' },
        { title: 'D' },
        { title: 'E', completed: true },
      )
      const { user } = renderApp()
      await user.click(screen.getByRole('button', { name: 'Удалить: B' }))
      await user.click(screen.getByRole('button', { name: 'Удалить: D' }))
      await user.click(screen.getByRole('button', { name: 'Очистить выполненные' }))
      await expectTitles(['C'])
      expect(toastMessage()).toHaveTextContent('Удалено задач: 4')

      await user.click(undoButton())
      expect(titles()).toEqual(['A', 'B', 'C', 'D', 'E'])
    })
  })

  describe('filters', () => {
    function seedMixed() {
      return seedTodos({ title: 'A' }, { title: 'B', completed: true }, { title: 'C' })
    }

    it('show the number of tasks in each group', () => {
      seedMixed()
      renderApp()
      expect(screen.getByRole('group', { name: 'Показать задачи' })).toBeInTheDocument()
      expect(filterButton('Все', 3)).toHaveAttribute('aria-pressed', 'true')
      expect(filterButton('Активные', 2)).toHaveAttribute('aria-pressed', 'false')
      expect(filterButton('Выполненные', 1)).toHaveAttribute('aria-pressed', 'false')
    })

    it('show only active or only completed tasks and keep the choice in the URL', async () => {
      seedMixed()
      const { user } = renderApp()

      await user.click(filterButton('Активные'))
      await expectTitles(['A', 'C'])
      expect(filterButton('Активные')).toHaveAttribute('aria-pressed', 'true')
      expect(window.location.hash).toBe('#/active')

      await user.click(filterButton('Выполненные'))
      await expectTitles(['B'])
      expect(window.location.hash).toBe('#/completed')

      await user.click(filterButton('Все'))
      await expectTitles(['A', 'B', 'C'])
      expect(window.location.hash).toBe('')
    })

    it('start from the filter in the URL', () => {
      seedMixed()
      window.history.replaceState(null, '', '/#/completed')
      renderApp()
      expect(titles()).toEqual(['B'])
      expect(filterButton('Выполненные')).toHaveAttribute('aria-pressed', 'true')
    })

    it('hide a task that no longer matches after it is toggled', async () => {
      seedMixed()
      window.history.replaceState(null, '', '/#/active')
      const { user } = renderApp()
      await user.click(checkbox('A'))
      await expectTitles(['C'])
      expect(filterButton('Активные', 1)).toBeInTheDocument()
      expect(filterButton('Выполненные', 2)).toBeInTheDocument()
    })

    it('hand the focus to the next row when the focused task leaves the view', async () => {
      seedMixed()
      window.history.replaceState(null, '', '/#/active')
      const { user } = renderApp()
      act(() => checkbox('A').focus())
      await user.keyboard(' ')

      await expectTitles(['C'])
      await waitFor(() => expect(row('C')).toHaveFocus())
    })

    it('hand the focus to the new-task field when the last task of the view leaves it', async () => {
      seedTodos({ title: 'A' })
      window.history.replaceState(null, '', '/#/active')
      const { user } = renderApp()
      act(() => checkbox('A').focus())
      await user.keyboard(' ')

      await expectTitles([])
      await waitFor(() => expect(newTaskInput()).toHaveFocus())
    })

    it('keep the focus on the checkbox when the task stays in the view', async () => {
      seedMixed()
      const { user } = renderApp()
      act(() => checkbox('A').focus())
      await user.keyboard(' ')
      await new Promise((resolve) => requestAnimationFrame(resolve))
      expect(checkbox('A')).toHaveFocus()
    })

    it('explain an empty filtered view', async () => {
      seedTodos({ title: 'A' })
      const { user } = renderApp()
      await user.click(filterButton('Выполненные'))
      expect(await screen.findByText('Пока ничего не выполнено')).toBeInTheDocument()

      await user.click(filterButton('Активные'))
      await user.click(checkbox('A'))
      expect(await screen.findByText('Всё сделано — можно выдохнуть.')).toBeInTheDocument()
    })

    it('switch to «Все» when a task is added in the «Выполненные» view', async () => {
      seedMixed()
      window.history.replaceState(null, '', '/#/completed')
      const { user } = renderApp()
      await addTodos(user, 'Новая')
      await expectTitles(['Новая', 'A', 'B', 'C'])
      expect(filterButton('Все')).toHaveAttribute('aria-pressed', 'true')
      expect(window.location.hash).toBe('')
    })

    it('stay on «Активные» when a task is added there', async () => {
      seedMixed()
      window.history.replaceState(null, '', '/#/active')
      const { user } = renderApp()
      await addTodos(user, 'Новая')
      expect(titles()).toEqual(['Новая', 'A', 'C'])
      expect(window.location.hash).toBe('#/active')
    })

    it('disappear with the footer when the last task is deleted', async () => {
      seedTodos({ title: 'A' })
      const { user } = renderApp()
      await user.click(screen.getByRole('button', { name: 'Удалить: A' }))
      await expectTitles([])
      expect(screen.queryByRole('group', { name: 'Показать задачи' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Очистить выполненные' })).not.toBeInTheDocument()
    })
  })

  describe('persistence', () => {
    it('restores text, completed state and order after a reload', async () => {
      const { user, unmount } = renderApp()
      await addTodos(user, 'Первая', 'Вторая', 'Третья')
      await user.click(checkbox('Вторая'))
      await user.dblClick(screen.getByText('Первая'))
      await user.type(screen.getByRole('textbox', { name: 'Изменить задачу' }), ' (изменена){Enter}')
      await user.click(screen.getByRole('button', { name: 'Удалить: Третья' }))
      await expectTitles(['Вторая', 'Первая (изменена)'])
      unmount()

      renderApp()
      expect(titles()).toEqual(['Вторая', 'Первая (изменена)'])
      expect(checkbox('Вторая')).toBeChecked()
      expect(checkbox('Первая (изменена)')).not.toBeChecked()
    })

    it('stores the documented JSON format', async () => {
      const { user } = renderApp()
      await addTodos(user, 'Купить молоко')
      const saved = readSaved()
      expect(saved).toEqual({
        version: 1,
        todos: [{ id: expect.any(String), title: 'Купить молоко', completed: false, createdAt: expect.any(Number) }],
      })
    })

    it('starts with an empty list instead of crashing on corrupted data, and recovers', async () => {
      window.localStorage.setItem(TODOS_STORAGE_KEY, '{"version":1,"todos":[{"id":')
      const { user } = renderApp()
      expect(screen.getByText('Список пуст')).toBeInTheDocument()
      await addTodos(user, 'Новая')
      expect(readSaved()?.todos.map((todo) => todo.title)).toEqual(['Новая'])
    })

    it('keeps the valid tasks of partly broken data', () => {
      window.localStorage.setItem(
        TODOS_STORAGE_KEY,
        JSON.stringify({
          version: 1,
          todos: [{ id: 'a', title: 'Целая', completed: true, createdAt: 1 }, { id: 5 }, null, { title: 'Без id' }],
        }),
      )
      renderApp()
      expect(titles()).toEqual(['Целая'])
      expect(checkbox('Целая')).toBeChecked()
    })

    it('ignores data of a future format version and does not overwrite it on load', () => {
      const future = JSON.stringify({
        version: 2,
        todos: [{ id: 'a', title: 'Из будущего', completed: false, createdAt: 1 }],
      })
      window.localStorage.setItem(TODOS_STORAGE_KEY, future)
      renderApp()
      expect(rows()).toHaveLength(0)
      expect(window.localStorage.getItem(TODOS_STORAGE_KEY)).toBe(future)
    })

    it('still shows the saved tasks when the storage quota is full', () => {
      seedTodos({ title: 'Сохранённая' })
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('full', 'QuotaExceededError')
      })
      renderApp()
      expect(titles()).toEqual(['Сохранённая'])
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('picks up changes made in another tab', async () => {
      seedTodos({ title: 'A' })
      renderApp()
      act(() => storageEventFromAnotherTab(makeTodos({ title: 'A', completed: true }, { title: 'Из другой вкладки' })))
      await expectTitles(['A', 'Из другой вкладки'])
      expect(checkbox('A')).toBeChecked()
      expect(screen.getByText('Выполнено 1 из 2')).toBeInTheDocument()
    })

    it('empties the list when another tab clears it', async () => {
      seedTodos({ title: 'A' })
      renderApp()
      act(() => storageEventFromAnotherTab(null))
      await expectTitles([])
      expect(screen.getByText('Список пуст')).toBeInTheDocument()
    })

    it('warns when the browser refuses to save, but keeps working in memory', async () => {
      const realSetItem = Storage.prototype.setItem
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
        if (key === TODOS_STORAGE_KEY) throw new DOMException('full', 'QuotaExceededError')
        realSetItem.call(this, key, value)
      })
      const { user } = renderApp()
      await addTodos(user, 'Только в памяти')

      expect(screen.getByRole('alert')).toHaveTextContent('Браузер не даёт сохранить задачи')
      expect(titles()).toEqual(['Только в памяти'])
    })
  })

  describe('keyboard', () => {
    it('focuses the new-task field with «/» from anywhere on the page', async () => {
      seedTodos({ title: 'A' })
      const { user } = renderApp()
      await user.click(screen.getByRole('heading', { name: 'Мои задачи' }))
      await user.keyboard('/')
      expect(newTaskInput()).toHaveFocus()
      expect(newTaskInput()).toHaveValue('')
    })

    it('types a real «/» while the user is typing in a field', async () => {
      seedTodos({ title: 'A' })
      const { user } = renderApp()
      await user.type(newTaskInput(), 'a/b')
      expect(newTaskInput()).toHaveValue('a/b')

      await user.dblClick(screen.getByText('A'))
      await user.keyboard('/')
      expect(screen.getByRole('textbox', { name: 'Изменить задачу' })).toHaveValue('A/')
    })

    it('focuses the new-task field with «/» while a checkbox has focus (a checkbox is not a text field)', async () => {
      seedTodos({ title: 'A' })
      const { user } = renderApp()
      act(() => checkbox('A').focus())
      await user.keyboard('/')
      expect(newTaskInput()).toHaveFocus()
    })

    it('focuses the new-task field with the «/» key of the Russian layout, where it types «.»', async () => {
      seedTodos({ title: 'A' })
      const { user } = renderApp()
      await user.click(screen.getByRole('heading', { name: 'Мои задачи' }))
      fireEvent.keyDown(document.body, { key: '.', code: 'Slash' })
      expect(newTaskInput()).toHaveFocus()

      // Typing a «.» in a field is left alone.
      expect(fireEvent.keyDown(newTaskInput(), { key: '.', code: 'Slash' })).toBe(true)
    })

    it('ignores «/» with modifier keys', async () => {
      const { user } = renderApp()
      await user.click(screen.getByRole('heading', { name: 'Мои задачи' }))
      await user.keyboard('{Control>}/{/Control}')
      expect(newTaskInput()).not.toHaveFocus()
    })

    it('makes the rows a single tab stop that follows the focus', () => {
      seedTodos({ title: 'A' }, { title: 'B' }, { title: 'C' })
      renderApp()
      expect(rows().map((item) => item.tabIndex)).toEqual([0, -1, -1])
      focusRow('B')
      expect(rows().map((item) => item.tabIndex)).toEqual([-1, 0, -1])
    })

    it('describes the row shortcuts to screen readers', () => {
      seedTodos({ title: 'A' })
      renderApp()
      expect(row('A')).toHaveAccessibleDescription(expect.stringMatching(/Delete.—.удалить/))
    })

    it('announces grabbing, dropping and cancelling a keyboard move', async () => {
      seedTodos({ title: 'A' }, { title: 'B' }, { title: 'C' })
      const { user } = renderApp()
      focusRow('B')

      await user.keyboard(' ')
      expect(status()).toHaveTextContent(
        '«B»: взята. Позиция 2 из 3. Стрелки — переместить, пробел — отпустить, Escape — отменить',
      )
      await user.keyboard(' ')
      expect(status()).toHaveTextContent('Задача отпущена. Позиция 2 из 3')

      await user.keyboard(' ')
      await user.keyboard('{Escape}')
      expect(status()).toHaveTextContent('Перемещение отменено')
    })
  })

  describe('theme', () => {
    it('switches between light and dark and remembers the choice', async () => {
      const { user, unmount } = renderApp()
      expect(document.documentElement.dataset.theme).toBe('light')

      await user.click(screen.getByRole('button', { name: 'Включить тёмную тему' }))
      expect(document.documentElement.dataset.theme).toBe('dark')
      expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
      expect(screen.getByRole('button', { name: 'Включить светлую тему' })).toBeInTheDocument()
      unmount()

      renderApp()
      expect(document.documentElement.dataset.theme).toBe('dark')
    })

    it('starts dark when the system prefers dark', () => {
      installMatchMedia({ '(prefers-color-scheme: dark)': true })
      renderApp()
      expect(document.documentElement.dataset.theme).toBe('dark')
      expect(screen.getByRole('button', { name: 'Включить светлую тему' })).toBeInTheDocument()
    })
  })

  describe('accessibility basics', () => {
    it('labels every control of a row with the task text', () => {
      seedTodos({ title: 'Купить молоко' })
      renderApp()
      const item = row('Купить молоко')
      expect(within(item).getByRole('checkbox', { name: 'Купить молоко' })).toBeInTheDocument()
      expect(within(item).getByRole('button', { name: 'Редактировать: Купить молоко' })).toBeInTheDocument()
      expect(within(item).getByRole('button', { name: 'Удалить: Купить молоко' })).toBeInTheDocument()
    })

    it('speaks every change once: the status line is not a second live region', async () => {
      const { user } = renderApp()
      await addTodos(user, 'A')
      expect(screen.getByText('Выполнено 0 из 1')).not.toHaveAttribute('aria-live')
      expect(document.querySelectorAll('[aria-live]')).toHaveLength(1)
    })

    it('hides the pointer-only hints from assistive technology', async () => {
      const { user } = renderApp()
      await addTodos(user, 'A')
      expect(screen.getByText('Двойной клик — изменить').closest('[aria-hidden="true"]')).not.toBeNull()
    })

    it('hides decorative parts from assistive technology', () => {
      seedTodos({ title: 'A' })
      const { container } = renderApp()
      for (const svg of container.querySelectorAll('svg')) {
        expect(svg.closest('[aria-hidden="true"]')).not.toBeNull()
      }
    })
  })
})
