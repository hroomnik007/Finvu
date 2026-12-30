import { useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'
import { useAuth } from '../context/AuthContext'
import { useTranslation } from '../i18n'
import { fetchVariableExpenses, variableExpenseQueryKey } from './useVariableExpenses'
import { pickerCategories, recentMonths, sortCategoriesByUsage } from '../utils/entryDefaults'
import type { Category, VariableExpense } from '../types'

/**
 * The user's own variable expenses of the last 3 months, newest month first:
 * the same cached queries the expense pages use.
 */
export function useRecentExpenses(): VariableExpense[] {
  const { user } = useAuth()
  const now = new Date()
  return useQueries({
    queries: recentMonths(now.getMonth() + 1, now.getFullYear(), 3).map(([m, y]) => ({
      queryKey: variableExpenseQueryKey(m, y),
      queryFn: () => fetchVariableExpenses(m, y),
      enabled: !!user,
    })),
    combine: rows,
  })
}
const rows = (results: { data?: VariableExpense[] }[]) => results.flatMap(r => r.data ?? [])

/**
 * Categories sorted for quick entry: most used in the last 3 months first,
 * unused ones A–Z. Only expense categories, plus `keepId` (the edited
 * expense's category) when it is of the other type.
 */
export function useCategoriesByUsage(categories: Category[], keepId?: string | null): Category[] {
  const { locale } = useTranslation()
  const recent = useRecentExpenses()
  return useMemo(
    () => sortCategoriesByUsage(pickerCategories(categories, 'expense', keepId), recent.map(e => e.categoryId), locale),
    [categories, recent, locale, keepId])
}
