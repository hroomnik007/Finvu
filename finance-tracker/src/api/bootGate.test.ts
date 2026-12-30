import { afterEach, describe, expect, it } from 'vitest'
import { cancelHeldRequests, holdRequests, releaseRequests, sessionConfirmed, waitsForSession } from './bootGate'

afterEach(cancelHeldRequests)

describe('boot gate', () => {
  it('requests wait until the session is confirmed', async () => {
    holdRequests()
    let through = false
    const waiting = sessionConfirmed().then(() => { through = true })
    await Promise.resolve()
    expect(through).toBe(false)
    releaseRequests()
    await waiting
    expect(through).toBe(true)
    await sessionConfirmed()
  })
  it('without a session they end as cancelled, which nobody takes for being offline', async () => {
    holdRequests()
    const waiting = sessionConfirmed()
    cancelHeldRequests()
    await expect(waiting).rejects.toMatchObject({ code: 'ERR_CANCELED' })
  })
  it('only the sign-in calls and the account check go through', () => {
    expect(waitsForSession('/api/transactions')).toBe(true)
    expect(waitsForSession('/api/auth/session-check')).toBe(true)
    expect(waitsForSession('/api/auth/me')).toBe(false)
    expect(waitsForSession('/api/auth/login')).toBe(false)
  })
})
