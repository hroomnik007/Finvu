import { describe, expect, it } from 'vitest'
import { limitFigure, memberFigure, shareFigure } from './categoryFigure'

const sum = (parts: { percent: number }[]) => parts.reduce((n, p) => n + p.percent, 0)

describe('limitFigure', () => {
  it('fills up to the share of the limit', () => {
    expect(limitFigure(50, 200, 'c')).toEqual({ parts: [{ id: 'spent', percent: 25, color: 'c' }] })
    expect(limitFigure(200, 200, 'c').limitAt).toBeUndefined()
  })
  it('past the limit fills the whole and marks where the limit was', () => {
    const f = limitFigure(200, 150, 'c')
    expect(sum(f.parts)).toBe(100)
    expect(f.limitAt).toBe(75)
  })
  it('has nothing to draw without a limit', () => {
    expect(limitFigure(50, 0, 'c')).toEqual({ parts: [] })
  })
})

describe('memberFigure', () => {
  const split = [{ id: 'a', amount: 30, color: 'x' }, { id: 'b', amount: 90, color: 'y' }, { id: 'c', amount: 0, color: 'z' }]
  it('leaves out members who spent nothing and measures against the limit', () => {
    expect(memberFigure(split, 120, 240).map(p => p.percent)).toEqual([12.5, 37.5])
  })
  it('never runs over the whole, also with no limit', () => {
    expect(sum(memberFigure(split, 120, 60))).toBe(100)
    expect(sum(memberFigure(split, 120, 0))).toBe(100)
    expect(memberFigure([], 0, 0)).toEqual([])
  })
})

it('shareFigure is a share of the total', () => {
  expect(shareFigure(25, 100, 'c')[0].percent).toBe(25)
  expect(shareFigure(0, 0, 'c')[0].percent).toBe(0)
})
