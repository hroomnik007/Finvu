import axios from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiClient, finishPendingLogout, refreshAccessToken } from '../api/client'
import { isLogoutPending, setLogoutPending } from './pendingLogout'

afterEach(() => { setLogoutPending(false); vi.restoreAllMocks() })

describe('sign-out waiting for a connection', () => {
  it('stays set while the server is unreachable and is cleared once it answers', async () => {
    setLogoutPending(true)
    const post = vi.spyOn(axios, 'post').mockRejectedValueOnce(new Error('Network Error')).mockResolvedValue({ data: {} })
    expect(await finishPendingLogout()).toBe(false)
    expect(isLogoutPending()).toBe(true)
    expect(await finishPendingLogout()).toBe(true)
    expect(isLogoutPending()).toBe(false)
    expect(post.mock.calls.every(([url]) => String(url).endsWith('/api/auth/logout'))).toBe(true)
  })

  it('never refreshes the session while waiting', async () => {
    setLogoutPending(true)
    const post = vi.spyOn(axios, 'post').mockResolvedValue({ data: { accessToken: 'x' } })
    await expect(refreshAccessToken()).rejects.toThrow()
    expect(post).not.toHaveBeenCalled()
  })

  it('goes out before a new sign-in', async () => {
    setLogoutPending(true)
    const order: string[] = []
    vi.spyOn(axios, 'post').mockImplementation(async () => { await Promise.resolve(); order.push('logout'); return { data: {} } })
    await apiClient.post('/api/auth/login', {}, {
      adapter: async config => { order.push('login'); return { data: {}, status: 200, statusText: 'OK', headers: {}, config } },
    })
    expect(order).toEqual(['logout', 'login'])
  })
})
