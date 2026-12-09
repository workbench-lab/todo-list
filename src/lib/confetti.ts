/** Random pieces for the confetti burst; generated in an event handler, rendered by <Confetti>. */
const COLORS = ['var(--accent)', 'var(--success)', '#ff9f6b', '#2dd4bf', '#f472b6', '#facc15']
const PIECES = 22

export interface Piece {
  x: number
  y: number
  rotate: number
  color: string
  wide: boolean
  delay: number
}

export interface Burst {
  id: number
  pieces: Piece[]
}

/** Builds a fresh random burst; called from the event handler that completes the last task. */
export function createBurst(id: number): Burst {
  const pieces = Array.from({ length: PIECES }, (_, index): Piece => {
    const angle = (index / PIECES) * Math.PI * 2 + (Math.random() - 0.5) * 0.5
    const distance = 46 + Math.random() * 46
    return {
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance - 10,
      rotate: (Math.random() - 0.5) * 540,
      color: COLORS[index % COLORS.length]!,
      wide: index % 3 === 0,
      delay: Math.random() * 0.08,
    }
  })
  return { id, pieces }
}
