import { describe, expect, it, vi } from 'vitest'
import { createId } from './id'

describe('createId', () => {
  it('uses crypto.randomUUID when it is available', () => {
    expect(createId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })

  it('falls back to a random id outside secure contexts (plain http on a LAN IP)', () => {
    vi.stubGlobal('crypto', {})
    try {
      const values = new Set(Array.from({ length: 200 }, () => createId()))
      expect(values.size).toBe(200)
      for (const value of values) expect(value).toMatch(/^[0-9a-z]+-[0-9a-z]+-[0-9a-z]+$/)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
