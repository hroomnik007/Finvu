import { describe, expect, it } from 'vitest'
import { revealBy } from './smoothFold'

describe('revealBy', () => {
  it('does not move what is already seen', () => expect(revealBy(100, 400, 64, 700)).toBe(0))
  it('moves just enough for the bottom edge', () => expect(revealBy(500, 900, 64, 700)).toBe(200))
  it('moves back to a top edge that is above', () => expect(revealBy(-50, 200, 64, 700)).toBe(-114))
  it('starts at the top when there is not enough room', () => expect(revealBy(300, 1200, 64, 700)).toBe(236))
})
