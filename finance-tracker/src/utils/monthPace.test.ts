import { describe, expect, it } from 'vitest'
import { averageLine, comparedDay, cumulativeByDay, monthPace } from './monthPace'

const row = (date: string, amount: number) => ({ date, amount })

describe('cumulativeByDay', () => {
  it('adds the days up and keeps quiet days flat', () => {
    expect(cumulativeByDay([row('2026-02-01', 10), row('2026-02-03', 5), row('2026-02-03', 1)], 4)).toEqual([10, 10, 16, 16])
  })
})

describe('averageLine', () => {
  it('averages months of different length by day and ends with their full totals', () => {
    const feb = { days: 28, rows: [row('2026-02-28', 100)] }
    const jan = { days: 31, rows: [row('2026-01-31', 50)] }
    const line = averageLine([jan, feb], 30)
    expect(line).toHaveLength(30)
    expect(line[27]).toBe(50)
    expect(line[29]).toBe(75)
  })
})

describe('monthPace', () => {
  const nov = { days: 30, rows: [row('2026-11-02', 60), row('2026-11-20', 40)] }
  it('compares only up to the given day; rows dated later do not count yet', () => {
    const p = monthPace([row('2026-12-01', 20), row('2026-12-24', 500)], [nov], 18, 31)
    expect([p.spent, p.baseSpent, p.diff]).toEqual([20, 60, -40])
    expect(p.now).toHaveLength(18)
    expect(p.base).toHaveLength(31)
  })
  it('on day 31 the shorter month counts whole', () => {
    expect(monthPace([row('2026-12-31', 100)], [nov], 31, 31).diff).toBe(0)
  })
  it('cent rounding leaves no difference', () => {
    expect(monthPace([row('2026-12-01', 0.1), row('2026-12-01', 0.2)], [{ days: 30, rows: [row('2026-11-01', 0.3)] }], 5, 31).diff).toBe(0)
  })
})

describe('comparedDay', () => {
  it('never names a day the compared month does not have', () => {
    expect(comparedDay(31, 31, 30)).toBe(30) // 31 December against November
    expect(comparedDay(29, 31, 28)).toBe(28) // 29 March against February
    expect(comparedDay(18, 31, 30)).toBe(18)
  })
  it('on the last day names the end of a longer month, which the figure includes', () => {
    expect(comparedDay(28, 28, 31)).toBe(31)
  })
})
