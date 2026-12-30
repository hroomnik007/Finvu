import { useQuery } from '@tanstack/react-query'
import { getMonthlySeries } from '../api/transactions'
import { useCategories } from './useCategories'
import { useVariableExpenses } from './useVariableExpenses'
import { useFixedExpenses } from './useFixedExpenses'
import { useBudgetStatus } from './useBudgetStatus'
import { useSharedBudgets } from './useSharedBudgets'
import { budgetLevel, limitIsFixedOnly } from '../utils/budgetLevel'

const ymOf = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`

/** The month to close: the one before today (the notification shows in the first week). */
export function closedMonth(today = new Date()): { month: number; year: number } {
  const d = new Date(today.getFullYear(), today.getMonth() - 1, 1)
  return { year: d.getFullYear(), month: d.getMonth() + 1 }
}

/** Days 1–7: the month before can be closed (notification, Prehľad strip). */
export function inCloseWeek(today = new Date()): boolean {
  return today.getDate() <= 7
}

/** "Hide until next month" on the Prehľad strip remembers the closed month here. */
export const MONTH_CLOSE_SEEN_KEY = 'finvu_month_close_seen'
export function monthCloseSeen(month: number, year: number): boolean {
  try { return localStorage.getItem(MONTH_CLOSE_SEEN_KEY) === ymOf(year, month) } catch { return false }
}
export function markMonthCloseSeen(month: number, year: number): void {
  try { localStorage.setItem(MONTH_CLOSE_SEEN_KEY, ymOf(year, month)) } catch { /* private mode */ }
}

/**
 * Figures of a month's close (own figures, like the page always showed):
 * income, expenses and result, the month before for comparison, categories
 * that ended over their limit and expenses without a category.
 */
export function useMonthClose(month: number, year: number) {
  const ym = ymOf(year, month)
  const prev = month === 1 ? ymOf(year - 1, 12) : ymOf(year, month - 1)
  const series = useQuery({
    queryKey: ['monthlySeries', prev, ym, 'personal'],
    queryFn: () => getMonthlySeries(prev, ym, 'personal'),
  })
  const { categories } = useCategories()
  const { variableExpenses, updateVariableExpense } = useVariableExpenses(month, year)
  const { fixedExpenses } = useFixedExpenses(month, year)
  const ownStatuses = useBudgetStatus({ categories, variableExpenses, fixedExpenses, month, year })
  // A shared limit is the family's, so it is measured with the family's spend
  const { familyStatuses } = useSharedBudgets(categories, month, year)
  const statuses = ownStatuses.map(s => familyStatuses.find(f => f.categoryId === s.categoryId) ?? s)

  const cur = series.data?.months.find(m => m.month === ym)
  const before = series.data?.months.find(m => m.month === prev)
  const income = cur?.income ?? 0
  const expense = cur?.expense ?? 0
  const over = statuses
    .filter(s => s.limit > 0 && budgetLevel(s.spent, s.limit, limitIsFixedOnly(categories.find(c => c.id === s.categoryId))) === 'over')
    .sort((a, b) => (b.spent - b.limit) - (a.spent - a.limit))
  const uncategorized = variableExpenses.filter(e => !e.categoryId).sort((a, b) => a.date.localeCompare(b.date))
  return {
    isLoading: series.isLoading, isError: series.isError, refetch: series.refetch,
    income, expense, result: income - expense,
    prev: before ? { income: before.income, expense: before.expense, result: before.income - before.expense } : null,
    over, uncategorized, categories, updateVariableExpense,
  }
}
