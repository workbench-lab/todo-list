export interface Todo {
  /** Stable unique id (UUID). */
  id: string
  /** Normalised task text: trimmed, single spaces, at most MAX_TITLE_LENGTH characters. */
  title: string
  completed: boolean
  /** Unix time in ms. */
  createdAt: number
}

export type Filter = 'all' | 'active' | 'completed'

export type Theme = 'light' | 'dark'

/**
 * A removed task and where it was, so the removal can be undone in place.
 * The neighbour ids keep it next to the same tasks even if others were added or moved meanwhile;
 * the index is the fallback when both neighbours are gone too.
 */
export interface RemovedEntry {
  todo: Todo
  index: number
  /** The task right above it at removal time (null at the top). */
  afterId: string | null
  /** The task right below it at removal time (null at the bottom). */
  beforeId: string | null
}
