import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { KeyboardEvent } from 'react'
import { clickable } from './clickable'

const key = (k: string, nested = false) => {
  const el = {}
  return { key: k, target: nested ? {} : el, currentTarget: el, preventDefault: vi.fn() } as unknown as KeyboardEvent<HTMLElement>
}

describe('clickable', () => {
  it('is focusable, has a role and activates on Enter and Space', () => {
    const fn = vi.fn()
    const p = clickable(fn)
    expect(p.role).toBe('button')
    expect(p.tabIndex).toBe(0)
    p.onKeyDown(key('Enter'))
    p.onKeyDown(key(' '))
    p.onKeyDown(key('a'))
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('ignores keys from a nested control', () => {
    const fn = vi.fn()
    clickable(fn).onKeyDown(key(' ', true))
    expect(fn).not.toHaveBeenCalled()
  })
})

// The rows and zones fixed in the a11y pass must stay keyboard-reachable.
const src = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8')
describe('keyboard-reachable click targets', () => {
  it.each([
    ['components/CsvImportModal.tsx', 2],
    ['components/Topbar.tsx', 1],
    ['pages/FixedExpenses.tsx', 1],
  ])('%s uses clickable()', (file, n) => {
    expect(src(file).match(/\{\.\.\.clickable\(/g)?.length ?? 0).toBeGreaterThanOrEqual(n)
  })
})
