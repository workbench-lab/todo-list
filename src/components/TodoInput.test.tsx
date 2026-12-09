import { createRef } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TodoInput } from './TodoInput'

function setup() {
  const onAdd = vi.fn()
  const inputRef = createRef<HTMLInputElement>()
  const user = userEvent.setup()
  render(<TodoInput onAdd={onAdd} inputRef={inputRef} />)
  const input = screen.getByRole('textbox', { name: 'Новая задача' })
  const button = screen.getByRole('button', { name: 'Добавить' })
  return { onAdd, inputRef, user, input, button }
}

describe('TodoInput', () => {
  it('exposes the field through inputRef (used by the «/» shortcut)', () => {
    const { inputRef, input } = setup()
    expect(inputRef.current).toBe(input)
  })

  it('submits the text and clears the field', async () => {
    const { onAdd, user, input } = setup()
    await user.type(input, 'Купить молоко{Enter}')
    expect(onAdd).toHaveBeenCalledExactlyOnceWith('Купить молоко')
    expect(input).toHaveValue('')
  })

  it('cannot submit whitespace', async () => {
    const { onAdd, user, input, button } = setup()
    await user.type(input, '   {Enter}')
    expect(onAdd).not.toHaveBeenCalled()
    expect(button).toBeDisabled()
    expect(input).toHaveValue('   ')
  })

  it('shows the «/» hint only while the field is empty', async () => {
    const { user, input } = setup()
    expect(screen.getByText('/', { selector: 'kbd' })).toBeInTheDocument()
    await user.type(input, 'a')
    expect(screen.queryByText('/', { selector: 'kbd' })).not.toBeInTheDocument()
  })

  it('announces the «/» shortcut on the field, not through the decorative keycap', () => {
    const { input } = setup()
    expect(input).toHaveAttribute('aria-keyshortcuts', '/')
    expect(screen.getByText('/', { selector: 'kbd' })).toHaveAttribute('aria-hidden', 'true')
  })

  it('shows a character counter from 160 characters and marks the limit', async () => {
    const { user, input } = setup()
    await user.click(input)
    await user.paste('x'.repeat(159))
    expect(screen.queryByText('159/200')).not.toBeInTheDocument()

    await user.paste('x')
    expect(screen.getByText('160/200')).not.toHaveAttribute('data-limit')

    await user.paste('x'.repeat(40))
    const counter = screen.getByText('200/200')
    expect(counter).toHaveAttribute('data-limit', 'true')
    expect(input).toHaveAccessibleDescription('200/200')
  })

  it('keeps the counter out of live regions, so it is not read out on every keystroke', async () => {
    const { user, input } = setup()
    await user.click(input)
    await user.paste('x'.repeat(170))
    const counter = screen.getByText('170/200')
    expect(counter.closest('[aria-live], [role="status"], [role="alert"]')).toBeNull()
  })

  it('gives every field instance its own counter id', async () => {
    const user = userEvent.setup()
    render(
      <>
        <TodoInput onAdd={vi.fn()} inputRef={createRef<HTMLInputElement>()} />
        <TodoInput onAdd={vi.fn()} inputRef={createRef<HTMLInputElement>()} />
      </>,
    )
    const fields = screen.getAllByRole('textbox', { name: 'Новая задача' })
    await user.click(fields[0]!)
    await user.paste('x'.repeat(165))
    await user.click(fields[1]!)
    await user.paste('y'.repeat(180))
    expect(fields[0]).toHaveAccessibleDescription('165/200')
    expect(fields[1]).toHaveAccessibleDescription('180/200')
  })

  it('does not accept more than 200 characters', async () => {
    const { user, input } = setup()
    await user.click(input)
    await user.paste('ж'.repeat(250))
    expect((input as HTMLInputElement).value).toHaveLength(200)
  })
})
