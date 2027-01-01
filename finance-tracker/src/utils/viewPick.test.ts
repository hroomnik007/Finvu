import { describe, expect, it } from 'vitest'
import { parseMonthPick } from './viewPick'

describe('parseMonthPick', () => {
  it('returns the month only to the page it was picked on', () => {
    const raw = '{"page":"income","month":11,"year":2026}'
    expect(parseMonthPick(raw, 'income')).toEqual({ page: 'income', month: 11, year: 2026 })
    expect(parseMonthPick(raw, 'dashboard')).toBeNull()
  })
  it('ignores nothing and damaged values', () => {
    for (const raw of [null, '{', '5', '{"page":"income","month":13,"year":2026}', '{"page":"income","month":1}']) {
      expect(parseMonthPick(raw, 'income')).toBeNull()
    }
  })
})
