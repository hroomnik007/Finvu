import { describe, expect, it } from 'vitest'
import { personColorById, personColors } from './personColor'

describe('personColors', () => {
  it('gives every member a different colour, whatever the order they come in', () => {
    const ids = ['a', 'f', 'k', 'p', 'u'].map(id => ({ id })) // same hash bucket
    expect(new Set(ids.map(m => personColorById(m.id).from)).size).toBe(1)
    const c = personColors(ids)
    expect(new Set([...c.values()].map(x => x.from)).size).toBe(5)
    expect(personColors([...ids].reverse())).toEqual(c)
  })
  it('uses the monogram the person picked', () => {
    const c = personColors([{ id: 'a', avatar_url: 'monogram:emerald-cyan' }, { id: 'b', avatar_url: 'monogram:emerald-cyan' }])
    expect(c.get('a')).toEqual({ from: 'var(--aurora-emerald)', to: 'var(--aurora-cyan)' })
    expect(c.get('b')!.from).not.toBe(c.get('a')!.from)
  })
})
