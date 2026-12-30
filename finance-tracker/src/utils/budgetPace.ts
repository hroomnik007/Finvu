import type { BudgetStatus, Category } from '../types'

interface FixedRow { categoryId?: string | null; categoryName?: string | null; amount: number }

const nameKey = (n?: string | null) => (n ?? '').trim().toLowerCase()

/**
 * What should be spent by today when the budget is used evenly. A category's
 * fixed payments fall on their own days, so they count once paid; only the rest
 * of its limit is spread over the days of the month.
 */
export function budgetPace({ statuses, categories, monthFixed, dueFixed, day, daysInMonth, family = false }: {
  statuses: Pick<BudgetStatus, 'categoryId' | 'limit'>[]
  categories: Category[]
  /** All fixed payments of the month / the ones already due */
  monthFixed: FixedRow[]
  dueFixed: FixedRow[]
  day: number
  daysInMonth: number
  family?: boolean
}): number {
  return statuses.reduce((sum, s) => {
    const cat = categories.find(c => c.id === s.categoryId)
    // The same pairing as the "spent" figure (useBudgetStatus)
    const mine = (row: FixedRow) => family && cat?.shared ? nameKey(row.categoryName) === nameKey(cat.name) : row.categoryId === s.categoryId
    const total = (rows: FixedRow[]) => rows.filter(mine).reduce((x, r) => x + r.amount, 0)
    return sum + total(dueFixed) + Math.max(0, s.limit - total(monthFixed)) * (day / daysInMonth)
  }, 0)
}
