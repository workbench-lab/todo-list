import { useCallback, useEffect, useState } from 'react'
import type { Filter } from '../types'

const HASHES: Record<Filter, string> = { all: '', active: '#/active', completed: '#/completed' }

export function parseFilterHash(hash: string): Filter {
  if (hash === HASHES.active) return 'active'
  if (hash === HASHES.completed) return 'completed'
  return 'all'
}

/** The current filter, kept in the URL hash (#/active, #/completed) so it survives a reload. */
export function useFilter() {
  const [filter, setFilterState] = useState<Filter>(() => parseFilterHash(window.location.hash))

  useEffect(() => {
    const onHashChange = () => setFilterState(parseFilterHash(window.location.hash))
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const setFilter = useCallback((next: Filter) => {
    setFilterState(next)
    const { pathname, search } = window.location
    window.history.replaceState(window.history.state, '', `${pathname}${search}${HASHES[next]}`)
  }, [])

  return { filter, setFilter }
}
