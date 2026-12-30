import { describe, expect, it } from 'vitest'
import { desktopColumns, moveCard, OVERVIEW_CARDS, parseLayout, type OverviewCard } from './overviewLayout'

describe('parseLayout', () => {
  it('falls back to the default for nothing or a damaged value', () => {
    for (const raw of [null, '{', '[]', '"x"', '{"order":5}']) {
      expect(parseLayout(raw, false)).toEqual({ order: [...OVERVIEW_CARDS], hidden: [] })
    }
  })
  it('drops unknown and repeated cards and adds the missing ones', () => {
    const l = parseLayout('{"order":["heatmap","x","heatmap","budget"],"hidden":["savings","x"]}', false)
    expect(l.order).toEqual(['heatmap', 'budget', 'balance', 'savings', 'forecast', 'upcoming', 'categories'])
    expect(l.hidden).toEqual(['savings'])
  })
})

describe('moveCard', () => {
  const order: OverviewCard[] = ['balance', 'savings', 'budget']
  it('swaps neighbours and stops at the ends', () => {
    expect(moveCard(order, 'budget', -1, order)).toEqual(['balance', 'budget', 'savings'])
    expect(moveCard(order, 'balance', -1, order)).toEqual(order)
    expect(moveCard(order, 'budget', 1, order)).toEqual(order)
  })
  it('jumps over a card the account cannot show', () => {
    expect(moveCard(order, 'budget', -1, ['balance', 'budget'])).toEqual(['budget', 'savings', 'balance'])
  })
})

describe('desktopColumns', () => {
  const byDefault = parseLayout(null, true).order
  it('keeps the original arrangement by default', () => {
    const original = {
      left: [{ columns: [['balance'], ['categories']] }, { wide: 'budget', columns: [[], []] }],
      right: ['savings', 'forecast', 'upcoming', 'heatmap'],
    }
    expect(desktopColumns(byDefault)).toEqual(original)
    expect(desktopColumns(byDefault.filter(c => c !== 'savings'))).toEqual({ ...original, right: ['forecast', 'upcoming', 'heatmap'] })
  })
  it('places every card once in any order', () => {
    const { left, right } = desktopColumns([...byDefault].reverse())
    const all = [...left.flatMap(b => [...(b.wide ? [b.wide] : []), ...b.columns.flat()]), ...right]
    expect(all.sort()).toEqual([...OVERVIEW_CARDS].sort())
  })
})
