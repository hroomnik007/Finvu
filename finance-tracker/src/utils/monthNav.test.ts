import { describe, expect, it } from 'vitest'
import { dragOffset, swipeStep } from './monthSwipe'
import { firstMonthOf, stepMonth } from './monthRange'
import { slideDirection } from './pageOrder'

describe('month swipe', () => {
  it('left is the next month, right the previous one, over the turn of the year too', () => {
    expect(stepMonth(12, 2026, swipeStep(-80))).toEqual({ month: 1, year: 2027 })
    expect(stepMonth(1, 2027, swipeStep(80))).toEqual({ month: 12, year: 2026 })
  })
  it('the card resists where there is no month', () => {
    expect(Math.abs(dragOffset(100, false))).toBeLessThan(dragOffset(100, true) / 2)
  })
  it('the first month is the tracking start, else the account\u2019s own', () => {
    expect(firstMonthOf({ tracking_start_date: '2026-08-01', createdAt: '2026-12-01T00:00:00Z' })).toEqual({ month: 8, year: 2026 })
    expect(firstMonthOf({ createdAt: '2026-11-15T10:00:00Z' })).toEqual({ month: 11, year: 2026 })
  })
})

describe('page slide', () => {
  it('follows the order of the menu', () => {
    expect(slideDirection('dashboard', 'income')).toBe(1)
    expect(slideDirection('categories', 'fixed-expenses')).toBe(-1)
    expect(slideDirection('income', 'income')).toBe(0)
  })
})
