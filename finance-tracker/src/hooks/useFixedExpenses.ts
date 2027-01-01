import { useCallback, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createTransaction, updateTransaction, deleteTransaction, changeFixedPrice, endFixedSeries, type TransactionPayload } from '../api/transactions'
import { useAuth } from '../context/AuthContext'
import { trackingStartOf } from '../utils/trackingStart'
import type { FixedExpense, ApiTransaction } from '../types'
import type { DataScope } from './useIncomes'
import { todayISO } from '../utils/format'
import { getAllTransactions } from '../api/allTransactions'
import { createNow, createOrQueue, isQueuedId, removeQueued, type InstantCreate } from '../lib/offlineQueue'
import { useOfflineQueue } from './useOfflineQueue'
import { queuedFixedRows } from '../utils/queuedRows'
import { markFresh, moveFresh } from '../lib/freshRows'
import { mayBeTaken } from '../utils/recurringNames'

export function parseDescription(desc: string | null, fallbackDay: number): { label: string; note: string; dayOfMonth: number; period?: 3 | 12; anchorMonth?: number } {
  if (!desc) return { label: '', note: '', dayOfMonth: fallbackDay }
  try {
    const obj = JSON.parse(desc)
    if (obj && typeof obj === 'object' && 'l' in obj) {
      return {
        label: String(obj.l ?? ''),
        note: String(obj.n ?? ''),
        dayOfMonth: typeof obj.d === 'number' && obj.d >= 1 && obj.d <= 31 ? obj.d : fallbackDay,
        // Quarterly / yearly: { p, m } — same reading as the backend's recurrenceOf
        ...((obj.p === 3 || obj.p === 12) && Number.isInteger(obj.m) && obj.m >= 1 && obj.m <= 12
          ? { period: obj.p as 3 | 12, anchorMonth: obj.m as number }
          : {}),
      }
    }
  } catch { /* not JSON — legacy plain text */ }
  return { label: desc, note: '', dayOfMonth: fallbackDay }
}

// A monthly item is stored exactly as before ({ l, n, d }): the description is the
// identity of the series, so existing items must keep theirs.
function encodeDescription(label: string, note: string, dayOfMonth: number, period?: number, anchorMonth?: number): string {
  const periodic = (period === 3 || period === 12) && anchorMonth !== undefined && anchorMonth >= 1 && anchorMonth <= 12
  return JSON.stringify(periodic ? { l: label, n: note, d: dayOfMonth, p: period, m: anchorMonth } : { l: label, n: note, d: dayOfMonth })
}

// `startDate` (YYYY-MM-DD) is the first month it applies; today when not given
function toPayload(expense: Omit<FixedExpense, 'id'>, startDate?: string): TransactionPayload {
  return {
    type: 'expense',
    amount: expense.amount,
    description: encodeDescription(expense.label, expense.note, expense.dayOfMonth, expense.period, expense.anchorMonth),
    date: startDate ?? todayISO(),
    isFixed: true,
    categoryId: expense.categoryId ?? null,
  }
}

// Whether the item is charged in the given calendar month (1–12) at all: a
// quarterly / yearly one counts in full in its months and not in between.
export function occursInMonth(item: Pick<FixedExpense, 'period' | 'anchorMonth'>, month: number): boolean {
  const every = item.period ?? 1
  if (every === 1 || !item.anchorMonth) return true
  return (((month - item.anchorMonth) % every) + every) % every === 0
}

// What the item costs per month on average (a yearly 600 € is 50 € a month)
export function monthlyEquivalent(item: Pick<FixedExpense, 'amount' | 'period'>): number {
  return item.amount / (item.period ?? 1)
}

// A fixed expense only becomes "spent" once its due day in the viewed month
// has actually arrived — a bill due on the 10th shouldn't count toward
// totals on the 1st. Months fully in the past always count in full (their
// due day has necessarily passed); months in the future never count yet.
export function isFixedExpenseDue(dayOfMonth: number, month: number, year: number, today: Date = new Date()): boolean {
  const curMonth = today.getMonth() + 1
  const curYear = today.getFullYear()
  if (year !== curYear) return year < curYear
  if (month !== curMonth) return month < curMonth
  // Due on the 29th–31st in a shorter month = due on its last day
  return Math.min(dayOfMonth, new Date(year, month, 0).getDate()) <= today.getDate()
}

function toFixedExpense(t: ApiTransaction): FixedExpense {
  const fallbackDay = t.date ? new Date(t.date + 'T12:00:00').getDate() : 1
  const parsed = parseDescription(t.description, fallbackDay)
  return {
    id: t.id,
    label: parsed.label,
    amount: t.amount,
    dayOfMonth: parsed.dayOfMonth,
    categoryId: t.categoryId ?? null,
    note: parsed.note,
    period: parsed.period ?? 1,
    anchorMonth: parsed.anchorMonth,
    ownerId: t.userId,
    categoryName: t.categoryName,
    categoryColor: t.categoryColor,
    categoryIcon: t.categoryIcon,
    endedOn: t.endedOn ?? null,
  }
}

// An ended item no longer applies from the month of its endedOn date on
export function isEndedInMonth(endedOn: string | null | undefined, ym: string): boolean {
  return !!endedOn && ym >= endedOn.substring(0, 7)
}

// Latest row of a recurring series: later date wins, and of two rows on the
// same date the later-created one — the same order the backend uses, so every
// view counts the same row of a series.
export function isNewerRow(a: Pick<ApiTransaction, 'date' | 'createdAt'>, b: Pick<ApiTransaction, 'date' | 'createdAt'>): boolean {
  if (a.date !== b.date) return a.date > b.date
  return (a.createdAt ?? '') > (b.createdAt ?? '')
}

export function fixedExpenseQueryKey(month: number | undefined, year: number | undefined, trackingStart: string | null | undefined, scope: DataScope = 'personal', includeEnded = false) {
  const monthStr = month !== undefined && year !== undefined
    ? `${year}-${String(month).padStart(2, '0')}`
    : null
  const base = scope === 'family'
    ? ['fixedExpenses', monthStr, trackingStart ?? null, 'family'] as const
    : ['fixedExpenses', monthStr, trackingStart ?? null] as const
  return includeEnded ? [...base, 'withEnded'] as const : base
}

export async function fetchFixedExpenses(
  month: number | undefined,
  year: number | undefined,
  trackingStart: string | null | undefined,
  scope: DataScope = 'personal',
  includeEnded = false,
): Promise<FixedExpense[]> {
  // Errors propagate so the page can show an error + retry instead of "no data".
  const monthStr = month !== undefined && year !== undefined
    ? `${year}-${String(month).padStart(2, '0')}`
    : undefined
  const trackingYM = trackingStart ? trackingStart.substring(0, 7) : null
  // If tracking_start_date is set and the viewed month is before it, show no fixed expenses
  if (monthStr && trackingYM && monthStr < trackingYM) return []

  if (!monthStr) {
    // "Now": each series once, at its price for the current month, with its
    // price history; ended series only when asked for (the management page).
    const data = await getAllTransactions({ type: 'expense', isFixed: true, scope })
    const now = new Date()
    const nowYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    const bySeries = new Map<string, ApiTransaction[]>()
    for (const t of data) {
      const key = `${t.userId}|${t.description ?? ''}`
      const list = bySeries.get(key)
      if (list) list.push(t); else bySeries.set(key, [t])
    }
    const result: FixedExpense[] = []
    for (const rows of bySeries.values()) {
      rows.sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt ?? '').localeCompare(b.createdAt ?? ''))
      const current = [...rows].reverse().find(r => r.date.substring(0, 7) <= nowYM) ?? rows[0]
      if (!includeEnded && isEndedInMonth(current.endedOn, nowYM)) continue
      result.push({ ...toFixedExpense(current), history: rows.map(r => ({ from: r.date.substring(0, 7), amount: r.amount })) })
    }
    return result
  }

  // A fixed expense is entered once and recurs every month after that — the
  // backend `month` param filters by creation date, not recurrence, so it
  // would hide a bill created in an earlier month. No month filter is sent;
  // each distinct bill (keyed by its description) counts once for the viewed
  // month using its most recent occurrence at or before that month's end,
  // matching the dedup in the getSummaryCards backend endpoint.
  const data = await getAllTransactions({ type: 'expense', isFixed: true, scope })
  const latestByIdentity = new Map<string, ApiTransaction>()
  for (const t of data) {
    if (t.date.substring(0, 7) > monthStr) continue
    // A row dated before the tracking start still counts from the start month
    // on (the month gate above already empties the earlier months).
    // Per owner: two members can both have a bill with the same label.
    const key = `${t.userId}|${t.description ?? ''}`
    const existing = latestByIdentity.get(key)
    if (!existing || isNewerRow(t, existing)) latestByIdentity.set(key, t)
  }
  return [...latestByIdentity.values()]
    .filter(t => !isEndedInMonth(t.endedOn, monthStr))
    .map(toFixedExpense)
    .filter(f => occursInMonth(f, month!))
}

export function useFixedExpenses(month?: number, year?: number, scope: DataScope = 'personal', includeEnded = false) {
  const { isAuthenticated, user } = useAuth()
  const qc = useQueryClient()
  const qKey = fixedExpenseQueryKey(month, year, trackingStartOf(user), scope, includeEnded)

  const { data: serverFixed, isLoading, isLoadingError: isError, refetch } = useQuery({
    queryKey: qKey,
    queryFn: () => fetchFixedExpenses(month, year, trackingStartOf(user), scope, includeEnded),
    enabled: isAuthenticated,
  })
  // Offline adds waiting to be sent show up first, marked `pending` (personal view only).
  const queue = useOfflineQueue()
  const monthKey = qKey[1]
  const fixedExpenses = useMemo(
    () => [...(scope === 'personal' ? queuedFixedRows(queue, monthKey, parseDescription, serverFixed).filter(f => month === undefined || occursInMonth(f, month)) : []), ...(serverFixed ?? [])],
    [serverFixed, queue, monthKey, month, scope],
  )

  const invalidate = useCallback(() => Promise.all([
    qc.invalidateQueries({ queryKey: ['fixedExpenses'] }),
    qc.invalidateQueries({ queryKey: ['summaryCards'] }),
    qc.invalidateQueries({ queryKey: ['dashboardChart'] }),
    qc.invalidateQueries({ queryKey: ['monthlySeries'] }),
    qc.invalidateQueries({ queryKey: ['subscriptionSuggestions'] }),
  ]), [qc])

  const addFixedExpense = useCallback(async (expense: Omit<FixedExpense, 'id'>, startDate?: string): Promise<void> => {
    const { queued } = await createOrQueue(toPayload(expense, startDate), createTransaction)
    if (!queued) await invalidate()
  }, [invalidate])

  /** Shows the payment at once and saves it behind (see createNow). Null: wait for the server (addFixedExpense). */
  const addFixedExpenseNow = useCallback((expense: Omit<FixedExpense, 'id'>, startDate?: string): InstantCreate | null => {
    if (mayBeTaken(qc, 'expense', expense.label)) return null
    const added = createNow(toPayload(expense, startDate), createTransaction, (serverId, id) => { moveFresh(id, serverId); return invalidate() })
    if (added) markFresh(added.id)
    return added
  }, [qc, invalidate])

  // `priceFrom` (YYYY-MM) makes a changed amount a price change from that month
  // on, so earlier months keep the old amount; without it the amount is a
  // correction of the current row.
  const updateFixedExpense = useCallback(async (id: string, changes: Partial<FixedExpense>, priceFrom?: string): Promise<void> => {
    const current = qc.getQueryData<FixedExpense[]>(qKey) ?? []
    const existing = current.find(e => e.id === id)
    const label = changes.label ?? existing?.label ?? ''
    const note = changes.note ?? existing?.note ?? ''
    const dayOfMonth = changes.dayOfMonth ?? existing?.dayOfMonth ?? 1
    const period = changes.period ?? existing?.period
    const anchorMonth = changes.anchorMonth ?? existing?.anchorMonth
    const priceChange = priceFrom !== undefined && changes.amount !== undefined && changes.amount !== existing?.amount
    await updateTransaction(id, {
      amount: priceChange ? undefined : changes.amount,
      description: encodeDescription(label, note, dayOfMonth, period, anchorMonth),
      categoryId: changes.categoryId !== undefined ? changes.categoryId : existing?.categoryId,
    })
    if (priceChange) await changeFixedPrice(id, changes.amount!, priceFrom)
    await invalidate()
  }, [qc, qKey, invalidate])

  const endFixedExpense = useCallback(async (id: string, lastMonth: string | null): Promise<void> => {
    await endFixedSeries(id, lastMonth)
    await invalidate()
  }, [invalidate])

  const deleteFixedExpense = useCallback(async (id: string): Promise<void> => {
    if (isQueuedId(id)) { removeQueued(id); return }
    await deleteTransaction(id)
    await invalidate()
  }, [invalidate])

  return { fixedExpenses, isLoading, isError, refetch, addFixedExpense, addFixedExpenseNow, updateFixedExpense, deleteFixedExpense, endFixedExpense }
}
