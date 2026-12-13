import { beforeEach, describe, expect, it } from 'vitest'
import { currentPage, resetErrorReporting, shouldSend, toReport } from './errorReporting'

describe('errorReporting', () => {
  beforeEach(() => resetErrorReporting())

  it('takes the page from the hash without its query', () => {
    expect(currentPage('#savings?id=abc')).toBe('savings')
    expect(currentPage('')).toBe('dashboard')
  })

  it('builds a report from an Error', () => {
    const r = toReport('error', new TypeError('x is undefined'), '#fixed', '2026.12.13')
    expect(r).toMatchObject({ kind: 'error', message: 'TypeError: x is undefined', page: 'fixed', build: '2026.12.13' })
  })

  it('ignores network failures and non-error values', () => {
    expect(toReport('unhandledrejection', new Error('Network Error'), '', undefined)).toBeNull()
    expect(toReport('unhandledrejection', { status: 500 }, '', undefined)).toBeNull()
  })

  it('sends the same message once and at most five per load', () => {
    const r = toReport('error', 'boom', '', undefined)!
    expect(shouldSend(r)).toBe(true)
    expect(shouldSend(r)).toBe(false)
    for (let i = 0; i < 4; i++) expect(shouldSend({ ...r, message: `m${i}` })).toBe(true)
    expect(shouldSend({ ...r, message: 'one too many' })).toBe(false)
  })
})
