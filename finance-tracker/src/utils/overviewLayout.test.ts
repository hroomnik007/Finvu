import { describe, expect, it } from 'vitest'
import { defaultDesktop, moveCard, OVERVIEW_CARDS, parseDesktop, parseLayout, placeCard, type OverviewCard } from './overviewLayout'

describe('parseLayout', () => {
  it('falls back to the default for nothing or a damaged value', () => {
    for (const raw of [null, '{', '[]', '"x"', '{"order":5}']) {
      expect(parseLayout(raw)).toEqual({ order: [...OVERVIEW_CARDS], hidden: [] })
    }
  })
  it('drops unknown and repeated cards and adds the missing ones', () => {
    const l = parseLayout('{"order":["heatmap","x","heatmap","budget"],"hidden":["savings","x"]}')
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

describe('parseDesktop', () => {
  it('falls back to the default, an older stored order keeps its hidden cards', () => {
    for (const raw of [null, '{', '"x"', '{"columns":5}']) expect(parseDesktop(raw)).toEqual(defaultDesktop())
    expect(parseDesktop('{"order":["heatmap","balance"],"hidden":["savings"]}')).toEqual({ ...defaultDesktop(), hidden: ['savings'] })
  })
  it('keeps every column card exactly once', () => {
    const l = parseDesktop('{"columns":[["heatmap","x","budget"],["heatmap","categories"]],"budgetTop":true}')
    expect(l.columns).toEqual([['heatmap', 'balance'], ['categories'], ['upcoming', 'forecast']])
    expect(l.budgetTop).toBe(true)
  })
})

describe('placeCard', () => {
  const { columns } = defaultDesktop()
  it('moves a card to another column, before a card or to the end', () => {
    expect(placeCard(columns, 'heatmap', 2, 'forecast')).toEqual([['balance'], [], ['upcoming', 'heatmap', 'forecast', 'categories']])
    expect(placeCard(columns, 'heatmap', 0)).toEqual([['balance', 'heatmap'], [], ['upcoming', 'forecast', 'categories']])
  })
  it('reorders inside a column', () => {
    expect(placeCard(columns, 'categories', 2, 'upcoming')[2]).toEqual(['categories', 'upcoming', 'forecast'])
  })
})
