import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { parseFilterHash, useFilter } from './useFilter'

describe('parseFilterHash', () => {
  it.each([
    ['', 'all'],
    ['#', 'all'],
    ['#/', 'all'],
    ['#/active', 'active'],
    ['#/completed', 'completed'],
    ['#/ACTIVE', 'all'],
    ['#active', 'all'],
    ['#/completed/extra', 'all'],
    ['#/unknown', 'all'],
  ])('%j → %s', (hash, expected) => {
    expect(parseFilterHash(hash)).toBe(expected)
  })
})

describe('useFilter', () => {
  it('starts from the filter in the URL hash', () => {
    window.history.replaceState(null, '', '/#/completed')
    const { result } = renderHook(() => useFilter())
    expect(result.current.filter).toBe('completed')
  })

  it('defaults to "all" without a hash', () => {
    const { result } = renderHook(() => useFilter())
    expect(result.current.filter).toBe('all')
  })

  it('writes the filter to the hash without adding history entries and keeps path and query', () => {
    window.history.replaceState(null, '', '/app/?lang=ru')
    const historyLength = window.history.length
    const { result } = renderHook(() => useFilter())

    act(() => result.current.setFilter('active'))
    expect(result.current.filter).toBe('active')
    expect(window.location.pathname).toBe('/app/')
    expect(window.location.search).toBe('?lang=ru')
    expect(window.location.hash).toBe('#/active')

    act(() => result.current.setFilter('completed'))
    expect(window.location.hash).toBe('#/completed')

    act(() => result.current.setFilter('all'))
    expect(result.current.filter).toBe('all')
    expect(window.location.href.endsWith('/app/?lang=ru')).toBe(true)
    expect(window.history.length).toBe(historyLength)
  })

  it('follows hash changes made outside the app (links, manual edits, back/forward)', () => {
    const { result } = renderHook(() => useFilter())
    act(() => {
      window.history.replaceState(null, '', '/#/active')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(result.current.filter).toBe('active')

    act(() => {
      window.history.replaceState(null, '', '/#/whatever')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(result.current.filter).toBe('all')
  })

  it('keeps setFilter stable between renders', () => {
    const { result, rerender } = renderHook(() => useFilter())
    const first = result.current.setFilter
    rerender()
    expect(result.current.setFilter).toBe(first)
  })
})
