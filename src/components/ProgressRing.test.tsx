import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ProgressRing } from './ProgressRing'

describe('ProgressRing', () => {
  it('says there are no tasks yet', () => {
    render(<ProgressRing completed={0} total={0} />)
    expect(screen.getByRole('img', { name: 'Задач пока нет' })).toHaveTextContent('0%')
  })

  it.each([
    [0, 3, 0],
    [1, 3, 33],
    [2, 3, 67],
    [1, 2, 50],
  ])('%i of %i done → %i%%', (completed, total, percent) => {
    render(<ProgressRing completed={completed} total={total} />)
    expect(screen.getByRole('img', { name: `Выполнено ${percent}%` })).toBeInTheDocument()
  })

  it('shows a check mark instead of 100% when everything is done', () => {
    render(<ProgressRing completed={4} total={4} />)
    const ring = screen.getByRole('img', { name: 'Выполнено 100%' })
    expect(ring).toHaveAttribute('data-done', 'true')
    expect(ring).not.toHaveTextContent('100%')
  })

  it('is not marked done while a task is left', () => {
    render(<ProgressRing completed={199} total={200} />)
    expect(screen.getByRole('img')).not.toHaveAttribute('data-done')
  })
})
