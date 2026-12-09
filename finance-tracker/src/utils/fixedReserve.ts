import type { FixedExpense } from '../types'
import { monthlyEquivalent, occursInMonth } from '../hooks/useFixedExpenses'

export interface IrregularCharge {
  item: FixedExpense
  year: number
  month: number
}

/** Quarterly and yearly items: what to put aside each month so the bill is covered when it comes. */
export function monthlyReserve(items: FixedExpense[]): number {
  return items.filter(e => (e.period ?? 1) !== 1).reduce((s, e) => s + monthlyEquivalent(e), 0)
}

/**
 * The next `count` quarterly / yearly charges from `today` on (this month's
 * only while its day has not passed yet), soonest first.
 */
export function upcomingIrregular(items: FixedExpense[], today: Date, count = 3): IrregularCharge[] {
  const y0 = today.getFullYear()
  const m0 = today.getMonth() + 1
  const d0 = today.getDate()
  const out: (IrregularCharge & { key: number })[] = []
  for (const item of items) {
    if ((item.period ?? 1) === 1) continue
    for (let step = 0; step <= 12; step++) {
      const m = ((m0 - 1 + step) % 12) + 1
      const y = y0 + Math.floor((m0 - 1 + step) / 12)
      if (step === 0 && item.dayOfMonth < d0) continue
      if (!occursInMonth(item, m)) continue
      out.push({ item, year: y, month: m, key: (y * 12 + m) * 32 + item.dayOfMonth })
      break
    }
  }
  return out.sort((a, b) => a.key - b.key).slice(0, count).map(({ item, year, month }) => ({ item, year, month }))
}
