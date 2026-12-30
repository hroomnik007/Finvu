import { beforeEach, describe, expect, it } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import { __resetQueueForTests, clearOfflineQueue, createNow, getQueue, setQueueUser } from '../lib/offlineQueue'
import { parseDescription } from '../hooks/useFixedExpenses'
import { queuedFixedRows } from './queuedRows'
import { mayBeTaken } from './recurringNames'

let qc: QueryClient
beforeEach(async () => { qc = new QueryClient(); __resetQueueForTests(); await clearOfflineQueue(); await setQueueUser('u1') })

const rent = { type: 'expense' as const, amount: 300, date: '2026-12-01', isFixed: true, description: JSON.stringify({ l: 'Nájom', n: '', d: 5, p: 3, m: 1 }) }

describe('mayBeTaken', () => {
  it('finds the name in any loaded list of the same type', () => {
    qc.setQueryData(['incomes', '2026-12', null], [{ id: 'a', label: 'Výplata', recurring: true }, { id: 'b', label: 'Bonus', recurring: false }])
    qc.setQueryData(['fixedExpenses', null, null, 'withEnded'], [{ id: 'c', label: 'Nájom' }])
    expect(mayBeTaken(qc, 'income', ' Výplata ')).toBe(true)
    expect(mayBeTaken(qc, 'income', 'Bonus')).toBe(false) // one-off incomes may share a name
    expect(mayBeTaken(qc, 'expense', 'Nájom')).toBe(true)
    expect(mayBeTaken(qc, 'expense', 'Výplata')).toBe(false)
  })

  it('counts one that is still being saved', () => {
    expect(mayBeTaken(qc, 'expense', 'Nájom')).toBe(false)
    createNow(rent, () => new Promise<never>(() => {}), async () => {}, () => true)
    expect(mayBeTaken(qc, 'expense', 'Nájom')).toBe(true)
    expect(mayBeTaken(qc, 'income', 'Nájom')).toBe(false)
  })
})

it('a fixed payment being saved keeps its period and is never listed twice', async () => {
  const added = createNow(rent, async () => ({ data: { id: 'srv' } }), () => new Promise<void>(() => {}), () => true)!
  expect(queuedFixedRows(getQueue(), null, parseDescription)).toMatchObject([{ period: 3, anchorMonth: 1, pending: 'sending' }])
  await added.done
  expect(queuedFixedRows(getQueue(), null, parseDescription, [{ id: 'srv' }])).toEqual([])
})
