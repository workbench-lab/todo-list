import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { THEME_STORAGE_KEY } from '../lib/storage'
import { installMatchMedia, setMediaQuery } from '../test/matchMedia'
import { useTheme } from './useTheme'

const DARK = '(prefers-color-scheme: dark)'
const REDUCED = '(prefers-reduced-motion: reduce)'

const root = document.documentElement
const themeColors = () =>
  Array.from(document.querySelectorAll('meta[name="theme-color"]'), (meta) => meta.getAttribute('content'))

describe('useTheme', () => {
  beforeEach(() => {
    document.head.innerHTML =
      '<meta name="theme-color" content="#f4f3ef" media="(prefers-color-scheme: light)">' +
      '<meta name="theme-color" content="#0b0d12" media="(prefers-color-scheme: dark)">'
  })

  afterEach(() => {
    document.head.innerHTML = ''
    Reflect.deleteProperty(document, 'startViewTransition')
  })

  it('follows a light system theme by default', () => {
    const { result } = renderHook(() => useTheme())
    expect(result.current.theme).toBe('light')
    expect(root.dataset.theme).toBe('light')
    expect(root.style.colorScheme).toBe('light')
    expect(themeColors()).toEqual(['#f4f3ef', '#f4f3ef'])
  })

  it('follows a dark system theme by default', () => {
    installMatchMedia({ [DARK]: true })
    const { result } = renderHook(() => useTheme())
    expect(result.current.theme).toBe('dark')
    expect(root.dataset.theme).toBe('dark')
    expect(themeColors()).toEqual(['#0b0d12', '#0b0d12'])
  })

  it('prefers a saved choice over the system theme', () => {
    installMatchMedia({ [DARK]: true })
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light')
    const { result } = renderHook(() => useTheme())
    expect(result.current.theme).toBe('light')
  })

  it('ignores an unknown saved value', () => {
    installMatchMedia({ [DARK]: true })
    window.localStorage.setItem(THEME_STORAGE_KEY, 'neon')
    const { result } = renderHook(() => useTheme())
    expect(result.current.theme).toBe('dark')
  })

  it('works without matchMedia at all', () => {
    Reflect.deleteProperty(window, 'matchMedia')
    const { result } = renderHook(() => useTheme())
    expect(result.current.theme).toBe('light')
  })

  it('toggles the theme, applies it to <html> and remembers the choice', () => {
    const { result } = renderHook(() => useTheme())

    act(() => result.current.toggleTheme())
    expect(result.current.theme).toBe('dark')
    expect(root.dataset.theme).toBe('dark')
    expect(root.style.colorScheme).toBe('dark')
    expect(themeColors()).toEqual(['#0b0d12', '#0b0d12'])
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')

    act(() => result.current.toggleTheme())
    expect(result.current.theme).toBe('light')
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
  })

  it('follows system theme changes until the user picks a theme, then stops', () => {
    const { result } = renderHook(() => useTheme())

    act(() => setMediaQuery(DARK, true))
    expect(result.current.theme).toBe('dark')
    act(() => setMediaQuery(DARK, false))
    expect(result.current.theme).toBe('light')

    act(() => result.current.toggleTheme())
    expect(result.current.theme).toBe('dark')
    act(() => setMediaQuery(DARK, true))
    act(() => setMediaQuery(DARK, false))
    expect(result.current.theme).toBe('dark')
  })

  it('does not follow the system when a choice was saved earlier', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light')
    const { result } = renderHook(() => useTheme())
    act(() => setMediaQuery(DARK, true))
    expect(result.current.theme).toBe('light')
  })

  it('keeps the saved theme when the storage quota is full', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    const { result } = renderHook(() => useTheme())
    expect(result.current.theme).toBe('dark')
  })

  it('still switches the theme when storage refuses to save it', () => {
    const { result } = renderHook(() => useTheme())
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    act(() => result.current.toggleTheme())
    expect(result.current.theme).toBe('dark')
  })

  describe('circular reveal', () => {
    /** Every stubbed transition; each stays «running» until skipped or until its animations are finished. */
    const transitions: { skipTransition: Mock<() => void>; finishReveal: Mock<() => void> }[] = []
    let runningAnimations: { effect: { pseudoElement: string }; finish: () => void }[] = []

    function stubViewTransitions() {
      const ready = Promise.resolve()
      const startViewTransition = vi.fn((update: () => void) => {
        update()
        let finish = () => {}
        const finished = new Promise<void>((resolve) => {
          finish = () => {
            runningAnimations = []
            resolve()
          }
        })
        const entry = { skipTransition: vi.fn(() => finish()), finishReveal: vi.fn(() => finish()) }
        transitions.push(entry)
        return { ready, finished, updateCallbackDone: ready, skipTransition: entry.skipTransition }
      })
      Object.defineProperty(document, 'startViewTransition', { configurable: true, value: startViewTransition })
      // The circle animation; finishing it ends its transition, like finishing every animation does in a browser.
      const animate = vi.fn(() => {
        const effect = { pseudoElement: '::view-transition-new(root)' }
        const animation = { effect, finish: transitions.at(-1)!.finishReveal }
        runningAnimations.push(animation)
        return animation
      })
      Object.defineProperty(root, 'animate', { configurable: true, value: animate })
      Object.defineProperty(document, 'getAnimations', { configurable: true, value: () => runningAnimations })
      return { startViewTransition, animate }
    }

    const press = () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))

    afterEach(() => {
      // End the transitions, so their press listeners do not outlive the test.
      for (const transition of transitions.splice(0)) transition.skipTransition()
      Reflect.deleteProperty(root, 'animate')
      Reflect.deleteProperty(document, 'getAnimations')
    })

    it('uses a view transition growing from the toggle when one is given and supported', async () => {
      const { startViewTransition, animate } = stubViewTransitions()
      const { result } = renderHook(() => useTheme())

      await act(async () => result.current.toggleTheme({ x: 10, y: 20 }))

      expect(startViewTransition).toHaveBeenCalledOnce()
      expect(result.current.theme).toBe('dark')
      expect(animate).toHaveBeenCalledOnce()
      type AnimateArgs = [{ clipPath: string[] }, { pseudoElement: string }]
      const [keyframes, options] = animate.mock.calls[0] as unknown as AnimateArgs
      expect(keyframes.clipPath[0]).toBe('circle(0px at 10px 20px)')
      expect(options.pseudoElement).toBe('::view-transition-new(root)')
    })

    it('ends a running reveal on the next press anywhere, so the page stops swallowing presses', async () => {
      stubViewTransitions()
      const { result } = renderHook(() => useTheme())
      await act(async () => result.current.toggleTheme({ x: 10, y: 20 }))
      expect(transitions[0]!.finishReveal).not.toHaveBeenCalled()

      press()
      expect(transitions[0]!.finishReveal).toHaveBeenCalledOnce()
      // Skipping a transition while its circle animates crashes Chrome when another one follows.
      expect(transitions[0]!.skipTransition).not.toHaveBeenCalled()
    })

    it('skips a reveal whose animation has not started yet', () => {
      stubViewTransitions()
      const { result } = renderHook(() => useTheme())
      act(() => result.current.toggleTheme({ x: 10, y: 20 }))

      press()
      expect(transitions[0]!.skipTransition).toHaveBeenCalledOnce()
    })

    it('stops listening for presses once the reveal is over', async () => {
      stubViewTransitions()
      const { result } = renderHook(() => useTheme())
      await act(async () => result.current.toggleTheme({ x: 10, y: 20 }))
      await act(async () => transitions[0]!.finishReveal())
      transitions[0]!.finishReveal.mockClear()

      press()
      expect(transitions[0]!.finishReveal).not.toHaveBeenCalled()
    })

    it('ends a running reveal before starting the next one, so two never overlap', async () => {
      const { startViewTransition } = stubViewTransitions()
      const { result } = renderHook(() => useTheme())
      await act(async () => result.current.toggleTheme({ x: 10, y: 20 }))
      await act(async () => result.current.toggleTheme({ x: 10, y: 20 }))

      expect(transitions[0]!.finishReveal).toHaveBeenCalledOnce()
      expect(startViewTransition).toHaveBeenCalledTimes(2)
      expect(result.current.theme).toBe('light')
      expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
    })

    it('switches instantly with prefers-reduced-motion', () => {
      installMatchMedia({ [REDUCED]: true })
      const { startViewTransition } = stubViewTransitions()
      const { result } = renderHook(() => useTheme())

      act(() => result.current.toggleTheme({ x: 10, y: 20 }))

      expect(startViewTransition).not.toHaveBeenCalled()
      expect(result.current.theme).toBe('dark')
    })

    it('switches instantly without an origin', () => {
      const { startViewTransition } = stubViewTransitions()
      const { result } = renderHook(() => useTheme())
      act(() => result.current.toggleTheme())
      expect(startViewTransition).not.toHaveBeenCalled()
      expect(result.current.theme).toBe('dark')
    })
  })
})
