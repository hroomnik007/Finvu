import type { BudgetStatus, Category } from '../types'

interface FixedRow { categoryId?: string | null; categoryName?: string | null; amount: number }

const nameKey = (n?: string | null) => (n ?? '').trim().toLowerCase()

interface FixedArgs {
  statuses: Pick<BudgetStatus, 'categoryId' | 'limit'>[]
  categories: Category[]
  /** All fixed payments of the month / the ones already due */
  monthFixed: FixedRow[]
  dueFixed: FixedRow[]
  family?: boolean
}

/** One category's fixed payments, paired the same way as its "spent" figure (useBudgetStatus). */
function fixedOf(rows: FixedRow[], categoryId: string, categories: Category[], family: boolean): number {
  const cat = categories.find(c => c.id === categoryId)
  const mine = (row: FixedRow) => family && cat?.shared ? nameKey(row.categoryName) === nameKey(cat.name) : row.categoryId === categoryId
  return rows.filter(mine).reduce((x, r) => x + r.amount, 0)
}

/**
 * What should be spent by today when the budget is used evenly. A category's
 * fixed payments fall on their own days, so they count once paid; only the rest
 * of its limit is spread over the days of the month.
 */
export function budgetPace({ statuses, categories, monthFixed, dueFixed, day, daysInMonth, family = false }: FixedArgs & { day: number; daysInMonth: number }): number {
  return statuses.reduce((sum, s) =>
    sum + fixedOf(dueFixed, s.categoryId, categories, family)
      + Math.max(0, s.limit - fixedOf(monthFixed, s.categoryId, categories, family)) * (day / daysInMonth), 0)
}

/** Fixed payments of the budget's categories that are still to come this month. */
export function fixedToCome({ statuses, categories, monthFixed, dueFixed, family = false }: FixedArgs): number {
  return statuses.reduce((sum, s) =>
    sum + Math.max(0, fixedOf(monthFixed, s.categoryId, categories, family) - fixedOf(dueFixed, s.categoryId, categories, family)), 0)
}
