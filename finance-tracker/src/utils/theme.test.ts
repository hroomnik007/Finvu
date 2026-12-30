import { afterEach, describe, expect, it, vi } from 'vitest'
import { forgetPickedColors, parseThemePreference, storedThemePreference } from './theme'

describe('parseThemePreference', () => {
  it('accepts the three known values', () => {
    expect(parseThemePreference('dark')).toBe('dark')
    expect(parseThemePreference('light')).toBe('light')
    expect(parseThemePreference('system')).toBe('system')
  })
  it('rejects anything else', () => {
    for (const v of [null, undefined, '', 'Light', 'blue', 1, {}]) expect(parseThemePreference(v)).toBeUndefined()
  })
})

describe('storedThemePreference', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('reads theme_preference from localStorage', () => {
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'theme_preference' ? 'light' : null) })
    expect(storedThemePreference()).toBe('light')
  })
  it('ignores garbage and missing storage', () => {
    vi.stubGlobal('localStorage', { getItem: () => 'neon' })
    expect(storedThemePreference()).toBeUndefined()
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked') } })
    expect(storedThemePreference()).toBeUndefined()
  })
})

describe('forgetPickedColors', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('drops saved button and background colours, keeps the theme', () => {
    const store = new Map([['accent_color_v2', '"#7C3AED"'], ['bg_color_dark_v2', '"#002041"'], ['bg_color_light_v2', '"#DAEAFA"'], ['theme_preference', 'light']])
    vi.stubGlobal('localStorage', { removeItem: (k: string) => store.delete(k) })
    forgetPickedColors()
    expect([...store.keys()]).toEqual(['theme_preference'])
  })
})
