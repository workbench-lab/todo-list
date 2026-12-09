import { describe, expect, it } from 'vitest'
import { createBurst } from './confetti'

describe('createBurst', () => {
  it('creates a burst with the given id and a ring of pieces', () => {
    const burst = createBurst(7)
    expect(burst.id).toBe(7)
    expect(burst.pieces).toHaveLength(22)
  })

  it('keeps every piece within the planned distance, rotation and delay', () => {
    for (let run = 0; run < 20; run++) {
      for (const piece of createBurst(run).pieces) {
        const distance = Math.hypot(piece.x, piece.y + 10)
        expect(distance).toBeGreaterThanOrEqual(46 - 1e-9)
        expect(distance).toBeLessThanOrEqual(92 + 1e-9)
        expect(Math.abs(piece.rotate)).toBeLessThanOrEqual(270)
        expect(piece.delay).toBeGreaterThanOrEqual(0)
        expect(piece.delay).toBeLessThan(0.08)
        expect(piece.color).toBeTruthy()
      }
    }
  })

  it('mixes colours and shapes', () => {
    const { pieces } = createBurst(1)
    expect(new Set(pieces.map((piece) => piece.color)).size).toBeGreaterThan(3)
    expect(pieces.some((piece) => piece.wide)).toBe(true)
    expect(pieces.some((piece) => !piece.wide)).toBe(true)
  })
})
