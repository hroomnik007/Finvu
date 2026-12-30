import { normalizeKeyword } from './importRules'

export interface NameSuggestion { name: string; categoryId: string }

/**
 * Names used before that start with the typed text (or have a word that does),
 * the most used first, each with the category it had last. `rows`: newest first.
 */
export function nameSuggestions(rows: { note: string; categoryId: string; transfer?: boolean }[], typed: string, max = 3): NameSuggestion[] {
  const q = normalizeKeyword(typed)
  if (!q) return []
  const found = new Map<string, NameSuggestion & { count: number; whole: boolean }>()
  for (const r of rows) {
    const key = normalizeKeyword(r.note)
    if (!key || key === q || r.transfer) continue
    const seen = found.get(key)
    if (seen) { seen.count++; seen.categoryId ||= r.categoryId; continue }
    const whole = key.startsWith(q)
    if (whole || key.includes(` ${q}`)) found.set(key, { name: r.note.trim(), categoryId: r.categoryId, count: 1, whole })
  }
  return [...found.values()]
    .sort((a, b) => Number(b.whole) - Number(a.whole) || b.count - a.count)
    .slice(0, max)
    .map(({ name, categoryId }) => ({ name, categoryId }))
}
