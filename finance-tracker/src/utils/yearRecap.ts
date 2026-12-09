import type { SeriesMonth } from '../api/transactions'
import { yearCategories } from './annual'
import { noSpendDays, dayBefore } from './noSpend'
import { toLocalISO } from './format'

/**
 * "Rok v číslach" is shown from 1 December to 31 January: in December for the
 * running year, in January for the year that just ended. Otherwise null.
 */
export function recapYear(today: Date): number | null {
  const m = today.getMonth() + 1
  if (m === 12) return today.getFullYear()
  if (m === 1) return today.getFullYear() - 1
  return null
}

export interface YearRecap {
  /** The month (YYYY-MM) with the highest expenses, and how much. */
  topMonth: { month: string; expense: number } | null
  /** The expense category that grew most against the year before (in money). */
  grew: { name: string; from: number; to: number } | null
  /** Days without a variable expense in the tracked part of the year so far. */
  noSpend: number
  /** The most frequent description among variable expenses. */
  merchant: { name: string; count: number } | null
}

export function buildYearRecap(opts: {
  year: number
  months: SeriesMonth[]
  prevMonths: SeriesMonth[]
  /** Variable expenses of the year: date (YYYY-MM-DD…) and description. */
  expenses: { date: string; description: string | null }[]
  trackingStart: string | null
  today: Date
}): YearRecap {
  const { year, months, prevMonths, expenses, trackingStart, today } = opts

  const withSpend = months.filter(m => m.expense > 0)
  const topMonth = withSpend.length
    ? withSpend.reduce((a, b) => (b.expense > a.expense ? b : a))
    : null

  const prevByName = new Map(yearCategories(prevMonths).map(c => [c.name.trim().toLowerCase(), c.total]))
  let grew: YearRecap['grew'] = null
  if (prevByName.size > 0) {
    for (const c of yearCategories(months)) {
      if (!c.name) continue
      const from = prevByName.get(c.name.trim().toLowerCase()) ?? 0
      if (c.total - from > 0 && (!grew || c.total - from > grew.to - grew.from)) grew = { name: c.name, from, to: c.total }
    }
  }

  const yearFirst = `${year}-01-01`
  const from = trackingStart && trackingStart > yearFirst ? trackingStart : yearFirst
  const yesterday = dayBefore(toLocalISO(today))
  const to = yesterday < `${year}-12-31` ? yesterday : `${year}-12-31`
  const noSpend = noSpendDays(expenses.map(e => e.date.slice(0, 10)), from, to)

  // Same shop written the same way, case and spaces aside; shown as most often typed
  const counts = new Map<string, { count: number; spellings: Map<string, number> }>()
  for (const e of expenses) {
    const raw = (e.description ?? '').trim()
    if (!raw) continue
    const key = raw.toLowerCase().replace(/\s+/g, ' ')
    const cur = counts.get(key) ?? { count: 0, spellings: new Map() }
    cur.count++
    cur.spellings.set(raw, (cur.spellings.get(raw) ?? 0) + 1)
    counts.set(key, cur)
  }
  let merchant: YearRecap['merchant'] = null
  for (const v of counts.values()) {
    if (v.count < 2 || (merchant && v.count <= merchant.count)) continue
    const name = [...v.spellings.entries()].sort((a, b) => b[1] - a[1])[0][0]
    merchant = { name, count: v.count }
  }

  return {
    topMonth: topMonth ? { month: topMonth.month, expense: topMonth.expense } : null,
    grew,
    noSpend,
    merchant,
  }
}
