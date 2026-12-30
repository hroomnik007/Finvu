import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  __resetQueueForTests, clearOfflineQueue, createNow, getQueue, INSTANT_TIMEOUT_MS, isQueuedId, setQueueUser,
} from './offlineQueue'
import { kvGet, kvSet } from './kvStore'
import { queuedVariableRows, rowActions } from '../utils/queuedRows'
import type { TransactionPayload } from '../api/transactions'

const payload: TransactionPayload = { type: 'expense', amount: 5, date: '2026-12-30', description: 'Káva', isFixed: false }
const httpErr = (status: number) => Object.assign(new Error('http'), { response: { status, data: {} } })
const online = () => true
const flushMicrotasks = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }

beforeEach(async () => { __resetQueueForTests(); await clearOfflineQueue(); await setQueueUser('u1') })
afterEach(() => { vi.useRealTimers() })

describe('createNow', () => {
  it('the row is there before the answer and never twice once the server list has it', async () => {
    let answer: (r: { data: { id: string } }) => void = () => {}
    let refetched = () => {}
    const added = createNow(payload, () => new Promise<{ data: { id: string } }>(r => { answer = r }), () => new Promise<void>(r => { refetched = r }), online)!
    const rows = queuedVariableRows(getQueue(), '2026-12')
    expect(rows).toMatchObject([{ id: added.id, amount: 5, pending: 'sending' }])
    expect(rowActions(rows[0], false)).toEqual({ canEdit: false, canDelete: false })

    answer({ data: { id: 'srv-1' } })
    expect(await added.done).toBe('srv-1')
    // Until the refetched list arrives the row stays; then the server's one takes over
    expect(queuedVariableRows(getQueue(), '2026-12', [])).toHaveLength(1)
    expect(queuedVariableRows(getQueue(), '2026-12', [{ id: 'srv-1' }])).toHaveLength(0)
    refetched()
    await flushMicrotasks()
    expect(getQueue()).toHaveLength(0)
  })

  it('a refused save is kept as failed and reported', async () => {
    const added = createNow(payload, async () => { throw httpErr(400) }, async () => {}, online)!
    await expect(added.done).rejects.toMatchObject({ response: { status: 400 } })
    expect(getQueue()).toMatchObject([{ status: 'failed', error: { status: 400 } }])
  })

  it('no connection, or no answer for long: it waits for one under the same key', async () => {
    vi.useFakeTimers()
    const added = createNow(payload, () => new Promise<never>(() => {}), async () => {}, online)!
    const key = getQueue()[0].key
    await vi.advanceTimersByTimeAsync(INSTANT_TIMEOUT_MS)
    expect(isQueuedId(await added.done)).toBe(true)
    expect(getQueue()).toMatchObject([{ status: 'pending', key }])
  })

  it('offline it joins the queue as before', async () => {
    const create = vi.fn()
    const added = createNow(payload, create, async () => {}, () => false)!
    expect(await added.done).toBe(added.id)
    expect(create).not.toHaveBeenCalled()
    expect(getQueue()).toMatchObject([{ status: 'pending' }])
  })

  it('an app closed in the middle of a save sends it again; a saved one is not repeated', async () => {
    const item = { payload, queuedAt: 1, attempts: 0, status: 'sending' }
    await kvSet('offline_queue_u2', [{ ...item, key: 'a' }, { ...item, key: 'b', serverId: 'srv-9' }])
    await setQueueUser('u2')
    expect(getQueue()).toMatchObject([{ key: 'a', status: 'pending' }])
  })

  it('is stored, so nothing is lost; nobody signed in means no instant save', async () => {
    createNow(payload, () => new Promise<never>(() => {}), async () => {}, online)
    expect(await kvGet('offline_queue_u1')).toMatchObject([{ status: 'sending' }])
    await setQueueUser(null)
    expect(createNow(payload, async () => ({ data: { id: 'x' } }), async () => {}, online)).toBeNull()
  })
})
