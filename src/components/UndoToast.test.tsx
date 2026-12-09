import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { UndoToast, type ToastState } from './UndoToast'

function setup(toast: ToastState | null, duration?: number) {
  const onUndo = vi.fn()
  const onExpire = vi.fn()
  const view = render(<UndoToast toast={toast} onUndo={onUndo} onExpire={onExpire} duration={duration} />)
  const update = (next: ToastState | null) =>
    view.rerender(<UndoToast toast={next} onUndo={onUndo} onExpire={onExpire} duration={duration} />)
  return { onUndo, onExpire, update, ...view }
}

const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const toastElement = () => screen.getByText(/Задача удалена|Удалено задач/).parentElement!

describe('UndoToast', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  it('renders nothing without a toast', () => {
    setup(null)
    expect(screen.queryByRole('button', { name: 'Отменить' })).not.toBeInTheDocument()
  })

  it('is rendered into document.body (a portal), outside the app root', () => {
    const { container } = setup({ id: 1, count: 1 })
    const button = screen.getByRole('button', { name: 'Отменить' })
    expect(container).not.toContainElement(button)
    expect(document.body).toContainElement(button)
  })

  it('names a single removal and counts several', () => {
    const { update } = setup({ id: 1, count: 1 })
    expect(screen.getByText('Задача удалена')).toBeInTheDocument()
    update({ id: 2, count: 3 })
    expect(screen.getByText('Удалено задач: 3')).toBeInTheDocument()
  })

  it('calls onUndo from the button', () => {
    const { onUndo } = setup({ id: 1, count: 1 })
    fireEvent.click(screen.getByRole('button', { name: 'Отменить' }))
    expect(onUndo).toHaveBeenCalledOnce()
  })

  it('expires after 6 seconds by default', () => {
    const { onExpire } = setup({ id: 1, count: 1 })
    advance(5999)
    expect(onExpire).not.toHaveBeenCalled()
    advance(1)
    expect(onExpire).toHaveBeenCalledOnce()
  })

  it('restarts the countdown on every new removal', () => {
    const { onExpire, update } = setup({ id: 1, count: 1 }, 1000)
    advance(800)
    update({ id: 2, count: 2 })
    advance(800)
    expect(onExpire).not.toHaveBeenCalled()
    advance(200)
    expect(onExpire).toHaveBeenCalledOnce()
  })

  it('pauses while hovered and resumes with the remaining time', () => {
    const { onExpire } = setup({ id: 1, count: 1 }, 1000)
    advance(400)
    fireEvent.pointerEnter(toastElement())
    advance(10_000)
    expect(onExpire).not.toHaveBeenCalled()

    fireEvent.pointerLeave(toastElement())
    advance(500)
    expect(onExpire).not.toHaveBeenCalled()
    advance(100)
    expect(onExpire).toHaveBeenCalledOnce()
  })

  it('pauses while the undo button has focus', () => {
    const { onExpire } = setup({ id: 1, count: 1 }, 1000)
    act(() => screen.getByRole('button', { name: 'Отменить' }).focus())
    advance(5000)
    expect(onExpire).not.toHaveBeenCalled()
    act(() => screen.getByRole('button', { name: 'Отменить' }).blur())
    advance(1000)
    expect(onExpire).toHaveBeenCalledOnce()
  })

  it('stays paused while hovered when another removal arrives, then counts down from the start', () => {
    const { onExpire, update } = setup({ id: 1, count: 1 }, 1000)
    fireEvent.pointerEnter(toastElement())
    update({ id: 2, count: 2 })
    advance(10_000)
    expect(onExpire).not.toHaveBeenCalled()

    fireEvent.pointerLeave(toastElement())
    advance(999)
    expect(onExpire).not.toHaveBeenCalled()
    advance(1)
    expect(onExpire).toHaveBeenCalledOnce()
  })

  it('stays paused while focused when another removal arrives', () => {
    const { onExpire, update } = setup({ id: 1, count: 1 }, 1000)
    act(() => screen.getByRole('button', { name: 'Отменить' }).focus())
    update({ id: 2, count: 2 })
    advance(10_000)
    expect(onExpire).not.toHaveBeenCalled()
  })

  it('does not leave the next toast paused when the hovered one closes under the pointer', () => {
    const { onExpire, update } = setup({ id: 1, count: 1 }, 1000)
    fireEvent.pointerEnter(toastElement())
    // Closed (undone or expired) with no pointerleave: the element just goes away.
    update(null)
    update({ id: 2, count: 1 })
    advance(1000)
    expect(onExpire).toHaveBeenCalledOnce()
  })

  it('marks the toast, so the app can tell whether the focus was inside it', () => {
    setup({ id: 1, count: 1 })
    expect(screen.getByRole('button', { name: 'Отменить' }).closest('[data-undo-toast]')).not.toBeNull()
  })

  describe('Ctrl/Cmd+Z', () => {
    it('undoes while the toast is shown', () => {
      const { onUndo } = setup({ id: 1, count: 1 })
      fireEvent.keyDown(window, { key: 'z', code: 'KeyZ', ctrlKey: true })
      fireEvent.keyDown(window, { key: 'я', code: 'KeyZ', metaKey: true }) // Russian layout, macOS
      expect(onUndo).toHaveBeenCalledTimes(2)
    })

    it('is left to a text field that has text to undo', () => {
      const { onUndo } = setup({ id: 1, count: 1 })
      const input = document.createElement('input')
      input.value = 'черновик'
      const textarea = document.createElement('textarea')
      document.body.append(input, textarea)
      try {
        fireEvent.keyDown(input, { key: 'z', code: 'KeyZ', ctrlKey: true })
        // A multi-line editor keeps the shortcut even when emptied: its own undo brings the text back.
        fireEvent.keyDown(textarea, { key: 'z', code: 'KeyZ', ctrlKey: true })
        expect(onUndo).not.toHaveBeenCalled()
      } finally {
        input.remove()
        textarea.remove()
      }
    })

    it('still undoes from an empty single-line field (e.g. the new-task field after the last row is deleted)', () => {
      const { onUndo } = setup({ id: 1, count: 1 })
      const input = document.createElement('input')
      document.body.append(input)
      try {
        fireEvent.keyDown(input, { key: 'z', code: 'KeyZ', ctrlKey: true })
        expect(onUndo).toHaveBeenCalledOnce()
      } finally {
        input.remove()
      }
    })

    it('still undoes when a checkbox or a button has focus (they are not text fields)', () => {
      const { onUndo } = setup({ id: 1, count: 1 })
      const checkbox = document.createElement('input')
      checkbox.type = 'checkbox'
      const button = document.createElement('button')
      document.body.append(checkbox, button)
      try {
        fireEvent.keyDown(button, { key: 'z', code: 'KeyZ', ctrlKey: true })
        fireEvent.keyDown(checkbox, { key: 'z', code: 'KeyZ', ctrlKey: true })
        expect(onUndo).toHaveBeenCalledTimes(2)
      } finally {
        checkbox.remove()
        button.remove()
      }
    })

    it('ignores Ctrl+Shift+Z (redo) and plain Z', () => {
      const { onUndo } = setup({ id: 1, count: 1 })
      fireEvent.keyDown(window, { key: 'Z', code: 'KeyZ', ctrlKey: true, shiftKey: true })
      fireEvent.keyDown(window, { key: 'z', code: 'KeyZ' })
      expect(onUndo).not.toHaveBeenCalled()
    })

    it('does nothing without a toast', () => {
      const { onUndo } = setup(null)
      fireEvent.keyDown(window, { key: 'z', code: 'KeyZ', ctrlKey: true })
      expect(onUndo).not.toHaveBeenCalled()
    })
  })
})
