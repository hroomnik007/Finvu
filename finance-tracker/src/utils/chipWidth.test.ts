import { describe, expect, it } from 'vitest'
import { wholeChipWidth } from './chipWidth'

describe('wholeChipWidth', () => {
  it('fills the row with whole chips, never narrower than the base width', () => {
    for (const row of [240, 268, 300, 480]) {
      const w = wholeChipWidth(row)
      const n = (row + 4) / (w + 4)
      expect(w).toBeGreaterThanOrEqual(76)
      expect(Math.abs(n - Math.round(n))).toBeLessThan(1e-9)
    }
  })
  it('keeps the base width when the row is not measured yet', () => {
    expect(wholeChipWidth(0)).toBe(76)
  })
})
