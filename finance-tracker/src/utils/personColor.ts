import { monogramGradientFor } from './avatar'

/** `from` is the person's solid colour (bars, names), from → to their avatar. */
export interface PersonColor { from: string; to: string }

const PALETTE: PersonColor[] = [
  { from: '#7C3AED', to: '#6D28D9' },
  { from: '#ec4899', to: '#db2777' },
  { from: '#10b981', to: '#059669' },
  { from: '#f59e0b', to: '#d97706' },
  { from: '#3b82f6', to: '#2563eb' },
]

function hashId(id: string): number {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = ((hash * 31) + id.charCodeAt(i)) | 0
  return Math.abs(hash)
}

export function personColorById(id: string): PersonColor {
  return PALETTE[hashId(id) % PALETTE.length]
}

/**
 * One colour per household member, the same in avatars, share bars and names
 * and the same for whoever is looking: the monogram the person picked in the
 * profile, otherwise one from the palette by id. Two members never share one
 * while the palette lasts.
 */
export function personColors(members: readonly { id: string; avatar_url?: string | null }[]): Map<string, PersonColor> {
  const out = new Map<string, PersonColor>()
  const used = new Set<string>()
  const sorted = [...members].sort((a, b) => (a.id < b.id ? -1 : 1))
  const take = (id: string, c: PersonColor) => { out.set(id, c); used.add(c.from) }
  for (const m of sorted) {
    const own = monogramGradientFor(m.avatar_url)
    if (own && !used.has(own[0])) take(m.id, { from: own[0], to: own[1] })
  }
  for (const m of sorted) {
    if (out.has(m.id)) continue
    const start = hashId(m.id) % PALETTE.length
    const order = PALETTE.map((_, i) => PALETTE[(start + i) % PALETTE.length])
    take(m.id, order.find(c => !used.has(c.from)) ?? order[0])
  }
  return out
}
