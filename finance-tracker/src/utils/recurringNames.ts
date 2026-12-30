import type { QueryClient } from '@tanstack/react-query'
import { getQueue } from '../lib/offlineQueue'
import type { FixedExpense, Income } from '../types'
import { queuedItemLabel } from './queuedRows'

/**
 * Whether a new recurring item may be refused because its name is taken (the
 * server knows a recurring series by its name). Looks at every list already
 * loaded and at the unsent items, on purpose wider than the server's rule
 * (ended and family items count too): true only means "ask the server first",
 * so the form waits for the answer instead of closing at once.
 */
export function mayBeTaken(qc: QueryClient, type: 'income' | 'expense', name: string): boolean {
  const wanted = name.trim()
  if (getQueue().some(q => q.payload.isFixed && q.payload.type === type && queuedItemLabel(q).trim() === wanted)) return true
  return type === 'income'
    ? qc.getQueriesData<Income[]>({ queryKey: ['incomes'] }).some(([, rows]) => rows?.some(r => r.recurring && r.label.trim() === wanted))
    : qc.getQueriesData<FixedExpense[]>({ queryKey: ['fixedExpenses'] }).some(([, rows]) => rows?.some(r => r.label.trim() === wanted))
}
