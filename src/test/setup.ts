import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { MotionGlobalConfig } from 'motion/react'
import { afterEach, beforeEach, vi } from 'vitest'
import { installMatchMedia } from './matchMedia'

// jsdom does not run animations: finish every motion animation instantly so AnimatePresence exits complete.
MotionGlobalConfig.skipAnimations = true

beforeEach(() => {
  window.localStorage.clear()
  window.history.replaceState(null, '', '/')
  delete document.documentElement.dataset.theme
  document.documentElement.style.colorScheme = ''
  // jsdom has no matchMedia; the default stub reports a light, motion-friendly system.
  installMatchMedia()
})

// Captured before any test can install fake timers.
const realSetTimeout = globalThis.setTimeout

afterEach(async () => {
  vi.useRealTimers()
  // Focus hand-offs wait one animation frame; let them land on this test's DOM, not on a row with the same id
  // in the next test.
  await new Promise((resolve) => realSetTimeout(resolve, 20))
  cleanup()
})
