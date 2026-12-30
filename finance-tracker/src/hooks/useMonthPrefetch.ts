import { useCallback, useEffect } from 'react'
import { useQueryClient, type FetchQueryOptions } from '@tanstack/react-query'
import type { Page } from '../App'
import { useAuth } from '../context/AuthContext'
import { getMonthlySeries, getSummaryCards } from '../api/transactions'
import { chartMonths, monthKey } from '../utils/balanceChart'
import { stepMonth } from '../utils/monthRange'
import { trackingStartOf } from '../utils/trackingStart'
import { whenIdle } from '../utils/preloadable'
import { fetchFixedExpenses, fixedExpenseQueryKey } from './useFixedExpenses'
import { fetchHouseholdMonth, householdMonthKey } from './useHousehold'
import { fetchIncomes, incomeQueryKey, type DataScope } from './useIncomes'
import { fetchVariableExpenses, variableExpenseQueryKey } from './useVariableExpenses'

/**
 * Loads the month next to the one in view, so changing it shows data at once:
 * the previous month (the usual way back) when the browser is idle, the other
 * one when a swipe heads there. Returns the loader for a swipe.
 */
export function useMonthPrefetch({ page, month, year, canPrev, scope }: { page: Page; month: number; year: number; canPrev: boolean; scope: DataScope }) {
  const qc = useQueryClient()
  const { user } = useAuth()
  const userId = user?.id
  const householdId = user?.household_id ?? null
  const start = trackingStartOf(user)

  const load = useCallback((step: -1 | 1) => {
    if (!userId) return Promise.resolve()
    const { month: m, year: y } = stepMonth(month, year, step)
    const income = (s: DataScope) => ({ queryKey: incomeQueryKey(m, y, start, s), queryFn: () => fetchIncomes(m, y, start, s) })
    const variable = (s: DataScope) => ({ queryKey: variableExpenseQueryKey(m, y, s), queryFn: () => fetchVariableExpenses(m, y, s) })
    const fixed = (s: DataScope) => ({ queryKey: fixedExpenseQueryKey(m, y, start, s), queryFn: () => fetchFixedExpenses(m, y, start, s) })
    const wanted = (): unknown[] => {
      switch (page) {
        case 'income': return [income('personal')]
        case 'variable-expenses': return [variable('personal'), fixed('personal')]
        // The list there is the whole series, only the comparison is by month
        case 'fixed-expenses': return [variable('personal')]
        case 'household': return householdId ? [{ queryKey: householdMonthKey(householdId, m, y), queryFn: () => fetchHouseholdMonth(householdId, m, y) }] : []
        case 'dashboard': {
          const now = new Date()
          const months = chartMonths(monthKey(y, m), monthKey(now.getFullYear(), now.getMonth() + 1))
          const from = months[0]
          const to = months[months.length - 1]
          return [
            income(scope), variable(scope), fixed(scope),
            { queryKey: ['summaryCards', y, m, scope], queryFn: () => getSummaryCards(y, m, scope) },
            { queryKey: ['monthlySeries', from, to, scope, null], queryFn: () => getMonthlySeries(from, to, scope) },
          ]
        }
        default: return []
      }
    }
    return Promise.all((wanted() as FetchQueryOptions[]).map(q => qc.prefetchQuery(q)))
  }, [qc, userId, householdId, start, page, month, year, scope])

  useEffect(() => {
    if (!canPrev) return
    return whenIdle([() => load(-1)])
  }, [canPrev, load])

  return useCallback((step: -1 | 1) => { void load(step) }, [load])
}
