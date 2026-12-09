import { describe, expect, it } from 'vitest'
import { activeBottomTab, BOTTOM_TABS, moreMenuPages } from './bottomNav'

describe('bottom nav model', () => {
  it('always has four tabs, the "+" goes between Výdavky and Príjmy', () => {
    expect(BOTTOM_TABS).toEqual(['dashboard', 'expenses', 'income', 'more'])
  })
  it.each([
    [false, false, ['search', 'annual', 'settings']],
    [true, false, ['search', 'savings', 'annual', 'settings']],
    [false, true, ['household', 'search', 'annual', 'settings']],
    [true, true, ['household', 'search', 'savings', 'annual', 'settings']],
  ])('Viac: savings=%s household=%s', (savingsEnabled, householdEnabled, more) => {
    expect(moreMenuPages({ savingsEnabled, householdEnabled })).toEqual(more)
  })
  it('maps pages to the active tab', () => {
    expect(activeBottomTab('dashboard')).toBe('dashboard')
    expect(activeBottomTab('income')).toBe('income')
    for (const p of ['variable-expenses', 'fixed-expenses', 'categories'] as const) expect(activeBottomTab(p)).toBe('expenses')
    for (const p of ['household', 'search', 'savings', 'annual', 'settings'] as const) expect(activeBottomTab(p)).toBe('more')
  })
})
