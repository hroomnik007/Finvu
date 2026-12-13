import { describe, expect, it } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import { PERSIST_BUSTER, PERSIST_MAX_AGE_MS, isUsableSnapshot, startQueryPersistence } from './queryPersist'
import { kvGet, kvSet } from './kvStore'

const state = { queries: [], mutations: [] }

describe('queryPersist', () => {
  it('keeps financial data on the device for at most 3 days', () => {
    expect(PERSIST_MAX_AGE_MS).toBe(3 * 24 * 60 * 60 * 1000)
    const now = Date.now()
    expect(isUsableSnapshot({ buster: PERSIST_BUSTER, savedAt: now - 1000, state }, now)).toBe(true)
    expect(isUsableSnapshot({ buster: PERSIST_BUSTER, savedAt: now - PERSIST_MAX_AGE_MS - 1, state }, now)).toBe(false)
    expect(isUsableSnapshot({ buster: 'v0', savedAt: now, state }, now)).toBe(false)
  })

  it('deletes an expired snapshot instead of leaving it on the device', async () => {
    const key = 'rq_cache_u-expired'
    await kvSet(key, { buster: PERSIST_BUSTER, savedAt: Date.now() - PERSIST_MAX_AGE_MS - 1, state })
    const stop = startQueryPersistence(new QueryClient(), 'u-expired')
    await new Promise(r => setTimeout(r, 0))
    await new Promise(r => setTimeout(r, 0))
    expect(await kvGet(key)).toBeUndefined()
    stop()
  })

  it('keeps a fresh snapshot', async () => {
    const key = 'rq_cache_u-fresh'
    await kvSet(key, { buster: PERSIST_BUSTER, savedAt: Date.now(), state })
    const stop = startQueryPersistence(new QueryClient(), 'u-fresh')
    await new Promise(r => setTimeout(r, 0))
    expect(await kvGet(key)).toBeDefined()
    stop()
  })
})
