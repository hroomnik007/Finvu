import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dehydrate, QueryClient } from '@tanstack/react-query'
import { cancelHeldRequests, sessionConfirmed } from '../api/bootGate'
import { __resetFastStart, fastStartUser, isUpdating, prepareFastStart } from './fastStart'
import { kvDel, kvSet } from './kvStore'
import { PERSIST_BUSTER } from './queryPersist'
import { OFFLINE_USER_KEY } from './userDataReset'
import * as pendingLogout from './pendingLogout'

const store = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } }
}
const snapshotOf = (savedAt: number) => {
  const qc = new QueryClient()
  qc.setQueryData(['variableExpenses', '2026-12'], [{ id: 'a' }])
  return { buster: PERSIST_BUSTER, savedAt, state: dehydrate(qc) }
}
const preload = async () => {}

beforeEach(async () => {
  vi.stubGlobal('localStorage', store())
  vi.stubGlobal('sessionStorage', store())
  vi.stubGlobal('window', { location: { hash: '' } })
  await kvSet(OFFLINE_USER_KEY, { id: 'u1' })
  await kvSet('rq_cache_u1', snapshotOf(Date.now()))
})
afterEach(async () => {
  cancelHeldRequests()
  __resetFastStart()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  await kvDel(OFFLINE_USER_KEY)
})

describe('prepareFastStart', () => {
  it('puts the stored data in place, marks it for a refresh and holds requests', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 120_000 } } })
    await prepareFastStart(qc, preload)
    expect(fastStartUser()).toEqual({ id: 'u1' })
    expect(isUpdating()).toBe(true)
    const query = qc.getQueryCache().find({ queryKey: ['variableExpenses', '2026-12'] })!
    expect(query.state.data).toEqual([{ id: 'a' }])
    // The copy is a second old and still has to be fetched again
    expect(query.state.isInvalidated).toBe(true)
    const through = vi.fn()
    void sessionConfirmed().then(through, () => {})
    await new Promise(r => setTimeout(r, 0))
    expect(through).not.toHaveBeenCalled()
  })

  it('starts the usual way after a sign-out, as a guest, in the admin and with old or no data', async () => {
    const usual = async () => {
      const qc = new QueryClient()
      await prepareFastStart(qc, preload)
      expect(fastStartUser()).toBeNull()
      expect(qc.getQueryCache().getAll()).toHaveLength(0)
      await sessionConfirmed()
    }
    const signedOut = vi.spyOn(pendingLogout, 'isLogoutPending').mockReturnValue(true)
    await usual()
    signedOut.mockRestore()
    sessionStorage.setItem('auth_guest', 'true')
    await usual()
    sessionStorage.removeItem('auth_guest')
    window.location.hash = '#admin'
    await usual()
    window.location.hash = ''
    await kvSet('rq_cache_u1', snapshotOf(Date.now() - 4 * 86_400_000))
    await usual()
    await kvDel('rq_cache_u1')
    await usual()
  })
})
