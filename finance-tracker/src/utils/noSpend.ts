import { toLocalISO } from './format'

/**
 * Days from `from` to `to` (YYYY-MM-DD, both included) with no variable expense,
 * the same rule as the heatmap's green days. Empty range (to < from) gives 0.
 */
export function noSpendDays(spendDates: Iterable<string>, from: string, to: string): number {
  if (!from || !to || to < from) return 0
  const spent = new Set(spendDates)
  const [fy, fm, fd] = from.split('-').map(Number)
  const d = new Date(fy, fm - 1, fd)
  let count = 0
  for (let iso = toLocalISO(d); iso <= to; d.setDate(d.getDate() + 1), iso = toLocalISO(d)) {
    if (!spent.has(iso)) count++
  }
  return count
}

/** The day before `iso` (YYYY-MM-DD). */
export function dayBefore(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return toLocalISO(new Date(y, m - 1, d - 1))
}
