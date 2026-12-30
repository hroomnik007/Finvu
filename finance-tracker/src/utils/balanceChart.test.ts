import { describe, expect, it } from 'vitest'
import { axisTop, chartMonths } from './balanceChart'

describe('chartMonths', () => {
  const recent = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']
  it('ends with the current month while the viewed one is among the six', () => {
    for (const viewed of recent) expect(chartMonths(viewed, '2026-12')).toEqual(recent)
  })
  it('an older month ends its own six, across a year boundary', () => {
    expect(chartMonths('2026-02', '2026-12')).toEqual(['2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02'])
  })
  it('a future month is the last one', () => {
    expect(chartMonths('2027-01', '2026-12').at(-1)).toBe('2027-01')
  })
})

describe('axisTop', () => {
  it('is a round number at or above the highest bar', () => {
    expect([0, 1, 950, 1000, 4559.57, 5200, 6100, 9000].map(axisTop)).toEqual([100, 1, 1000, 1000, 5000, 6000, 8000, 10000])
  })
})
