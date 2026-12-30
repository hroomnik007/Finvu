import { describe, expect, it } from 'vitest'
import { groupToasts } from './toastGroups'
import type { Toast } from './toastStore'

const action = { label: 'Späť', onAction: () => {} }
const saved: Toast = { id: 1, message: 'Uložené', variant: 'success', action }
const limit: Toast = { id: 2, message: 'Limit' }
const a1: Toast = { id: 3, message: 'Prvý výdavok', variant: 'achievement' }
const a2: Toast = { id: 4, message: 'Desať výdavkov', variant: 'achievement' }

describe('groupToasts', () => {
  it('a save with a limit warning and two achievements is one card that keeps its button', () => {
    expect(groupToasts([limit, saved, a1, a2])).toEqual([{ main: saved, lines: [limit], achievements: [a1, a2] }])
  })
  it('every message with its own button keeps a card; the rest joins the newest', () => {
    const deleted: Toast = { id: 5, message: 'Zmazané', variant: 'success', action }
    const cards = groupToasts([saved, deleted, a1])
    expect(cards.map(c => c.main.id)).toEqual([1, 5])
    expect(cards[1].achievements).toEqual([a1])
  })
  it('an error stands alone and never carries good news', () => {
    const error: Toast = { id: 6, message: 'Neuložené', variant: 'error' }
    const cards = groupToasts([error, a1])
    expect(cards.map(c => [c.main.id, c.achievements.length])).toEqual([[6, 0], [3, 1]])
  })
  it('a success leads over a plain message', () => {
    const done: Toast = { id: 7, message: 'Vrátené', variant: 'success' }
    expect(groupToasts([done, limit])).toEqual([{ main: done, lines: [limit], achievements: [] }])
  })
  it('nothing to show', () => { expect(groupToasts([])).toEqual([]) })
})
