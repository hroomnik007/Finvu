import { afterEach, describe, expect, it, vi } from 'vitest'
import { mustReload } from './sessionSync'
import { getAccessToken, refreshAccessToken, setAccessToken, setSessionUserId, tokenUserId } from '../api/client'
import axios from 'axios'

const token = (userId: string) => `h.${btoa(JSON.stringify({ userId, email: 'a@b.sk' })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.s`

afterEach(() => { setSessionUserId(null); setAccessToken(null); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('other tabs', () => {
  it('start over when their account signed out or another one signed in', () => {
    expect(mustReload({ type: 'signed-out' }, 'a')).toBe(true)
    expect(mustReload({ type: 'signed-in', userId: 'b' }, 'a')).toBe(true)
    expect(mustReload({ type: 'signed-in', userId: 'a' }, 'a')).toBe(false)
    expect(mustReload({ type: 'signed-in', userId: 'b' }, null)).toBe(false)
  })
})

describe('token refresh', () => {
  it('reads whose token it is', () => {
    expect(tokenUserId(token('u-1'))).toBe('u-1')
    expect(tokenUserId('garbage')).toBeNull()
  })

  it("never takes over another account's token", async () => {
    const reload = vi.fn()
    vi.stubGlobal('window', { location: { reload } })
    vi.spyOn(axios, 'post').mockResolvedValue({ data: { accessToken: token('b') } })
    setSessionUserId('a')
    setAccessToken('old')
    const settled = await Promise.race([refreshAccessToken().then(() => 'done', () => 'failed'), new Promise(r => setTimeout(() => r('waiting'), 30))])
    expect(settled).toBe('waiting')
    expect(reload).toHaveBeenCalledOnce()
    expect(getAccessToken()).toBe('old')
  })
})
