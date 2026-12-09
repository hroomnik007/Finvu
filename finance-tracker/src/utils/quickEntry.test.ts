import { describe, expect, it } from 'vitest'
import { parseQuickEntry } from './quickEntry'

const today = new Date(2026, 11, 9)

describe('parseQuickEntry', () => {
  it('reads description and amount in either order', () => {
    expect(parseQuickEntry('kaufland 42,30', today)).toEqual({ amount: 42.3, description: 'kaufland', date: null })
    expect(parseQuickEntry('42.30 kaufland', today)).toEqual({ amount: 42.3, description: 'kaufland', date: null })
  })
  it('"včera" at the end moves the date to yesterday', () => {
    expect(parseQuickEntry('Shell 58 včera', today)).toEqual({ amount: 58, description: 'Shell', date: '2026-12-08' })
    expect(parseQuickEntry('tesco 12 Yesterday', new Date(2026, 0, 1)).date).toBe('2025-12-31')
  })
  it('ignores a currency sign and keeps numbers inside the description', () => {
    expect(parseQuickEntry('dm 2 kusy 9,90€', today)).toEqual({ amount: 9.9, description: 'dm 2 kusy', date: null })
  })
  it('no amount: description only', () => {
    expect(parseQuickEntry('kaufland', today)).toEqual({ amount: null, description: 'kaufland', date: null })
  })
})
