/**
 * A controllable window.matchMedia for jsdom, which has none.
 *
 * `installMatchMedia({ '(prefers-color-scheme: dark)': true })` makes that query match;
 * `setMediaQuery(query, matches)` flips one later. Both notify the `change` listeners, which matters because
 * motion reads `(prefers-reduced-motion)` once per module and then only listens for changes.
 */
type Listener = (event: MediaQueryListEvent) => void

/** Queries that mean the same thing (motion asks the short form, the app the long one). */
const ALIASES: Record<string, string[]> = {
  '(prefers-reduced-motion: reduce)': ['(prefers-reduced-motion)'],
}

const state = new Map<string, boolean>()
// Kept across tests on purpose: listeners registered by libraries at import time must keep hearing changes.
const listeners = new Map<string, Set<Listener>>()

function listenersOf(query: string): Set<Listener> {
  let own = listeners.get(query)
  if (!own) {
    own = new Set()
    listeners.set(query, own)
  }
  return own
}

function createList(query: string): MediaQueryList {
  const own = listenersOf(query)
  const list = {
    media: query,
    get matches() {
      return state.get(query) ?? false
    },
    onchange: null,
    addEventListener: (_type: string, listener: Listener) => own.add(listener),
    removeEventListener: (_type: string, listener: Listener) => own.delete(listener),
    addListener: (listener: Listener) => own.add(listener),
    removeListener: (listener: Listener) => own.delete(listener),
    dispatchEvent: () => true,
  }
  return list as unknown as MediaQueryList
}

function expand(values: Record<string, boolean>): Map<string, boolean> {
  const expanded = new Map<string, boolean>()
  for (const [query, matches] of Object.entries(values)) {
    expanded.set(query, matches)
    for (const alias of ALIASES[query] ?? []) expanded.set(alias, matches)
  }
  return expanded
}

function notify(query: string, matches: boolean) {
  const event = { matches, media: query } as MediaQueryListEvent
  for (const listener of [...listenersOf(query)]) listener(event)
}

/** Replaces window.matchMedia; every query not listed does not match. */
export function installMatchMedia(initial: Record<string, boolean> = {}) {
  const next = expand(initial)
  const previous = new Map(state)
  state.clear()
  for (const [query, matches] of next) state.set(query, matches)
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => createList(query),
  })
  for (const query of new Set([...previous.keys(), ...next.keys()])) {
    const matches = state.get(query) ?? false
    if ((previous.get(query) ?? false) !== matches) notify(query, matches)
  }
}

/** Changes one query (and its aliases) and fires `change` like a real system setting change. */
export function setMediaQuery(query: string, matches: boolean) {
  for (const [key, value] of expand({ [query]: matches })) {
    if ((state.get(key) ?? false) === value) continue
    state.set(key, value)
    notify(key, value)
  }
}
