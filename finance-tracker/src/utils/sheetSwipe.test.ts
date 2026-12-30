import { describe, expect, it } from 'vitest'
import { swipeCloses } from './sheetSwipe'

describe('swipeCloses', () => {
  it('closes past a third of a small sheet, or 140 px of a tall one', () => {
    expect(swipeCloses(110, 0, 300)).toBe(true)
    expect(swipeCloses(90, 0, 300)).toBe(false)
    expect(swipeCloses(150, 0, 800)).toBe(true)
    expect(swipeCloses(130, 0, 800)).toBe(false)
  })
  it('closes on a quick flick, not on a twitch', () => {
    expect(swipeCloses(45, 0.9, 800)).toBe(true)
    expect(swipeCloses(20, 2, 800)).toBe(false)
  })
})
