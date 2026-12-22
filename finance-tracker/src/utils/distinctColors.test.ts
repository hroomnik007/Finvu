import { describe, expect, it } from 'vitest'
import { distinctColors } from './distinctColors'

describe('distinctColors', () => {
  it('keeps colours that differ and replaces only the repeated one', () => {
    const out = distinctColors(['#3B82F6', '#EC4899', '#3b82f6'])
    expect(out.slice(0, 2)).toEqual(['#3B82F6', '#EC4899'])
    expect(out[2].toLowerCase()).not.toBe('#3b82f6')
  })
  it('gives every one of 20 categories its own colour, even when all are stored alike', () => {
    const out = distinctColors(Array.from({ length: 20 }, () => '#3B82F6'))
    expect(new Set(out).size).toBe(20)
    expect(out.every(c => /^#[0-9a-f]{6}$/i.test(c))).toBe(true)
  })
  it('replaces something that is not a hex colour', () => {
    expect(distinctColors(['var(--x)'])[0]).toMatch(/^#/)
  })
})
