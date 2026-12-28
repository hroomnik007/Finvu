import { describe, expect, it } from 'vitest'
import { createModalHistory } from './modalHistory'

/** A browser history of page / dialog entries; go() and timers run on flush(). */
function setup() {
  const entries = [0]
  let at = 0
  let tasks: (() => void)[] = []
  let pageBacks = 0
  const pop = (steps: number) => {
    at = Math.max(0, at - steps)
    if (!modal.onPop()) pageBacks++
  }
  const modal = createModalHistory({
    depth: () => entries[at],
    push: d => { entries.splice(at + 1); entries.push(d); at++ },
    back: steps => { tasks.push(() => pop(steps)) },
    defer: fn => { tasks.push(fn) },
  })
  const flush = () => { while (tasks.length) { const t = tasks; tasks = []; t.forEach(f => f()) } }
  return {
    modal, flush,
    userBack: () => { pop(1); flush() },
    navigate: () => { entries.splice(at + 1); entries.push(0); at++ },
    get depth() { return entries[at] },
    get at() { return at },
    get pageBacks() { return pageBacks },
  }
}

describe('modalHistory', () => {
  it('Back closes the dialog and leaves the page alone', () => {
    const h = setup()
    let closed = 0
    const done = h.modal.opened(() => { closed++; done() })
    expect(h.at).toBe(1)
    h.userBack()
    expect(closed).toBe(1)
    expect(h.at).toBe(0)
    expect(h.pageBacks).toBe(0)
  })

  it('closing with the button removes the entry again', () => {
    const h = setup()
    h.modal.opened(() => {})()
    h.flush()
    expect(h.at).toBe(0)
    expect(h.pageBacks).toBe(0)
  })

  it('stacked dialogs close one at a time', () => {
    const h = setup()
    const log: string[] = []
    const a = h.modal.opened(() => { log.push('a'); a() })
    const b = h.modal.opened(() => { log.push('b'); b() })
    h.userBack()
    expect(log).toEqual(['b'])
    expect(h.depth).toBe(1)
    h.userBack()
    expect(log).toEqual(['b', 'a'])
    expect(h.at).toBe(0)
  })

  it('one dialog replaced by another in the same step keeps one entry', () => {
    const h = setup()
    h.modal.opened(() => {})()
    let closed = false
    const b = h.modal.opened(() => { closed = true; b() })
    h.flush()
    expect(h.at).toBe(1)
    h.userBack()
    expect(closed).toBe(true)
    expect(h.at).toBe(0)
  })

  it('a dialog that refuses to close (saving) keeps its entry', () => {
    const h = setup()
    h.modal.opened(() => {})
    h.userBack()
    expect(h.depth).toBe(1)
  })

  it('a dialog opened while the previous entry is being removed survives', () => {
    const h = setup()
    h.modal.opened(() => {})()
    let closed = false
    // settle has asked for the step back, the pop has not arrived yet
    h.modal.opened(() => {})()
    h.modal.opened(() => { closed = true })
    h.flush()
    expect(closed).toBe(false)
    expect(h.depth).toBe(1)
  })

  it('after a dialog that navigated away, one Back skips its leftover entry', () => {
    const h = setup()
    const done = h.modal.opened(() => {})
    done(); h.navigate(); h.flush()
    expect(h.at).toBe(2)
    h.userBack()
    expect(h.at).toBe(0)
  })
})
