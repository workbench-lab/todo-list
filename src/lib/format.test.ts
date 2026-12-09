import { describe, expect, it } from 'vitest'
import { formatToday, pluralize, TASK_FORMS, toLocalDateString } from './format'

describe('pluralize (Russian)', () => {
  it.each([
    [0, 'задач'],
    [1, 'задача'],
    [2, 'задачи'],
    [3, 'задачи'],
    [4, 'задачи'],
    [5, 'задач'],
    [11, 'задач'],
    [12, 'задач'],
    [14, 'задач'],
    [21, 'задача'],
    [22, 'задачи'],
    [25, 'задач'],
    [101, 'задача'],
    [111, 'задач'],
    [112, 'задач'],
    [1000, 'задач'],
  ])('%i → «%s»', (count, expected) => {
    expect(pluralize(count, TASK_FORMS)).toBe(expected)
  })

  it('works with any set of forms', () => {
    const forms = ['Осталась', 'Осталось', 'Осталось'] as const
    expect(pluralize(1, forms)).toBe('Осталась')
    expect(pluralize(3, forms)).toBe('Осталось')
    expect(pluralize(31, forms)).toBe('Осталась')
  })
})

describe('formatToday', () => {
  it('formats the weekday, day and month in Russian with a capital first letter', () => {
    expect(formatToday(new Date(2026, 11, 9))).toBe('Среда, 9 декабря')
    expect(formatToday(new Date(2026, 0, 1))).toBe('Четверг, 1 января')
    expect(formatToday(new Date(2024, 1, 29))).toBe('Четверг, 29 февраля')
  })
})

describe('toLocalDateString', () => {
  it('formats the local calendar date as YYYY-MM-DD with zero padding', () => {
    expect(toLocalDateString(new Date(2026, 0, 5))).toBe('2026-01-05')
    expect(toLocalDateString(new Date(2026, 11, 31))).toBe('2026-12-31')
  })

  it('uses the local date near midnight (not the UTC date)', () => {
    expect(toLocalDateString(new Date(2026, 2, 1, 0, 0, 1))).toBe('2026-03-01')
    expect(toLocalDateString(new Date(2026, 1, 28, 23, 59, 59))).toBe('2026-02-28')
  })
})
