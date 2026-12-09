import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { getStorage, loadTheme, THEME_STORAGE_KEY, writeRaw } from '../lib/storage'
import type { Theme } from '../types'

const THEME_COLORS: Record<Theme, string> = { light: '#f4f3ef', dark: '#0b0d12' }
const DARK_QUERY = '(prefers-color-scheme: dark)'

function systemTheme(): Theme {
  return typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light'
}

function applyTheme(theme: Theme) {
  const root = document.documentElement
  root.dataset.theme = theme
  root.style.colorScheme = theme
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    meta.setAttribute('content', THEME_COLORS[theme])
  })
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Ends a running reveal at once by finishing its animations (the circle and the browser's own one).
 * skipTransition() is only the fallback for before they start: called while they run and followed by another
 * transition, it crashes Chrome's renderer.
 */
function endReveal(transition: ViewTransition) {
  let finishedAny = false
  for (const animation of document.getAnimations?.() ?? []) {
    if ((animation.effect as KeyframeEffect | null)?.pseudoElement?.startsWith('::view-transition')) {
      animation.finish()
      finishedAny = true
    }
  }
  if (!finishedAny) transition.skipTransition()
}

/**
 * Light/dark theme. Follows the system until the user picks one; the pick is remembered.
 * index.html applies the same theme before the first paint, so there is no flash.
 */
export function useTheme() {
  const [explicit, setExplicit] = useState(() => loadTheme() !== null)
  const [theme, setTheme] = useState<Theme>(() => loadTheme() ?? systemTheme())
  // The applied theme, read when a switch is committed: with a reveal that may be after a later toggle started.
  const themeRef = useRef(theme)
  const revealRef = useRef<ViewTransition | null>(null)

  useEffect(() => {
    themeRef.current = theme
    applyTheme(theme)
  }, [theme])

  useEffect(() => {
    if (explicit || typeof window.matchMedia !== 'function') return
    const query = window.matchMedia(DARK_QUERY)
    const onChange = () => setTheme(query.matches ? 'dark' : 'light')
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [explicit])

  const switchTheme = useCallback((origin?: { x: number; y: number }) => {
    const commit = () => {
      const next: Theme = themeRef.current === 'dark' ? 'light' : 'dark'
      themeRef.current = next
      writeRaw(getStorage(), THEME_STORAGE_KEY, next)
      applyTheme(next)
      flushSync(() => {
        setTheme(next)
        setExplicit(true)
      })
    }

    if (!origin || typeof document.startViewTransition !== 'function' || prefersReducedMotion()) {
      commit()
      return
    }

    const transition = document.startViewTransition(commit)
    revealRef.current = transition
    // While the reveal runs, the page is a snapshot and every press hits <html>: a press ends it instead,
    // so at most that one press is lost rather than every press for the whole animation.
    const onPress = () => endReveal(transition)
    document.addEventListener('pointerdown', onPress, { capture: true, once: true })
    transition.finished
      .catch(() => {
        /* A skipped transition still applies the theme. */
      })
      .finally(() => {
        document.removeEventListener('pointerdown', onPress, { capture: true })
        if (revealRef.current === transition) revealRef.current = null
      })

    const radius = Math.hypot(
      Math.max(origin.x, window.innerWidth - origin.x),
      Math.max(origin.y, window.innerHeight - origin.y),
    )
    transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${origin.x}px ${origin.y}px)`,
              `circle(${radius}px at ${origin.x}px ${origin.y}px)`,
            ],
          },
          { duration: 380, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', pseudoElement: '::view-transition-new(root)' },
        )
      })
      .catch(() => {
        /* The transition was skipped before it started; the theme is already applied. */
      })
  }, [])

  /** Switches the theme; with `origin` (the toggle's centre) it is revealed as a growing circle. */
  const toggleTheme = useCallback(
    (origin?: { x: number; y: number }) => {
      const running = revealRef.current
      if (!running) {
        switchTheme(origin)
        return
      }
      // Two transitions never overlap: the running reveal ends at once and the next one starts after it.
      endReveal(running)
      void running.finished.catch(() => {}).then(() => switchTheme(origin))
    },
    [switchTheme],
  )

  return { theme, toggleTheme }
}
