import { describe, expect, it } from 'vitest'
import { wholePercents } from './wholePercents'

describe('wholePercents', () => {
  it('always adds up to 100', () => {
    expect(wholePercents([1, 1, 1])).toEqual([34, 33, 33])
    expect(wholePercents([769.9, 420, 333.33, 12.01]).reduce((a, b) => a + b, 0)).toBe(100)
  })
  it('gives zeros when there is nothing to split', () => {
    expect(wholePercents([0, 0])).toEqual([0, 0])
    expect(wholePercents([])).toEqual([])
  })
})
