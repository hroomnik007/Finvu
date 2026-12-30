import { apiClient } from './client'
import type { ApiTransaction, ApiSummary } from '../types'
import { announceAchievementUnlocks } from '../utils/achievementEvents'
import { announceNotificationsRefresh } from '../utils/notificationEvents'
import { postIdempotent, type IdempotentOptions } from './idempotency'

export interface TransactionParams {
  month?: string
  type?: 'income' | 'expense'
  isFixed?: boolean
  limit?: number
  offset?: number
  /** 'family' also returns the other sharing household members' rows. */
  scope?: 'personal' | 'family'
  /** Search: text (description, note, category), amount range, date range. */
  q?: string
  minAmount?: number
  maxAmount?: number
  from?: string
  to?: string
  /** Family scope only: one household member's rows (user id). */
  member?: string
  /** Only rows with this tag (N7). */
  tag?: string
}

export interface TransactionPayload {
  categoryId?: string | null
  type: 'income' | 'expense'
  amount: number
  description?: string
  date: string
  isFixed?: boolean
  tagId?: string | null
  /** Transfer between household members (one-off, no category, no tag) */
  isTransfer?: boolean
}

/** Everything the filter matches, not only the loaded page. One-off rows; transfers count nowhere. */
export interface TransactionSums {
  expense: { count: number; total: number }
  income: { count: number; total: number }
  /** Matched recurring series: one row stands for many months, so they are in no sum */
  recurring: number
}

export async function getTransactions(
  params: TransactionParams = {}
): Promise<{ data: ApiTransaction[]; total: number; sums?: TransactionSums }> {
  const query: Record<string, string> = {}
  if (params.month) query.month = params.month
  if (params.type) query.type = params.type
  if (params.isFixed !== undefined) query.isFixed = String(params.isFixed)
  if (params.limit !== undefined) query.limit = String(params.limit)
  if (params.offset !== undefined) query.offset = String(params.offset)
  if (params.scope === 'family') query.scope = 'family'
  if (params.q) query.q = params.q
  if (params.minAmount !== undefined) query.minAmount = String(params.minAmount)
  if (params.maxAmount !== undefined) query.maxAmount = String(params.maxAmount)
  if (params.from) query.from = params.from
  if (params.to) query.to = params.to
  if (params.member) query.member = params.member
  if (params.tag) query.tag = params.tag

  const { data } = await apiClient.get('/api/transactions', { params: query })
  return data
}

export async function createTransaction(
  payload: TransactionPayload,
  opts: IdempotentOptions = {}
): Promise<{ data: ApiTransaction }> {
  const { data } = await postIdempotent<{ data: ApiTransaction; newlyUnlockedAchievements?: unknown }>(apiClient.post, '/api/transactions', payload, opts)
  announceAchievementUnlocks(data.newlyUnlockedAchievements)
  // A new transaction (income, expense, fixed expense) can generate a budget,
  // fixedDue or income notification — refresh the bell without waiting for
  // the periodic poll.
  announceNotificationsRefresh()
  return data
}

export async function createTransactionsBulk(
  items: Omit<TransactionPayload, 'isFixed'>[],
  opts: IdempotentOptions = {}
): Promise<{ created: number }> {
  const { data } = await postIdempotent<{ created: number; newlyUnlockedAchievements?: unknown }>(apiClient.post, '/api/transactions/bulk', { items }, opts)
  announceAchievementUnlocks(data.newlyUnlockedAchievements)
  announceNotificationsRefresh()
  return data
}

export async function bulkSetTransactionCategory(ids: string[], categoryId: string | null): Promise<{ updated: number }> {
  const { data } = await apiClient.patch('/api/transactions/bulk', { ids, categoryId })
  return data
}

export async function bulkDeleteTransactions(ids: string[]): Promise<{ deleted: number }> {
  const { data } = await apiClient.post('/api/transactions/bulk-delete', { ids })
  announceNotificationsRefresh()
  return data
}

/** A new price from `from` (YYYY-MM); older months keep the old amount. */
export async function changeFixedPrice(id: string, amount: number, from: string): Promise<void> {
  await apiClient.post(`/api/transactions/${id}/price-change`, { amount, from })
}

/** Ends a recurring item after `lastMonth` (YYYY-MM, inclusive); null brings it back. */
export async function endFixedSeries(id: string, lastMonth: string | null): Promise<void> {
  await apiClient.post(`/api/transactions/${id}/end`, { lastMonth })
}

/** Indexes of the rows that already exist (same date, type and amount). */
export async function findDuplicateRows(items: { date: string; type: 'income' | 'expense'; amount: number }[]): Promise<number[]> {
  const { data } = await apiClient.post('/api/transactions/duplicates', { items })
  return (data as { duplicates: number[] }).duplicates
}

export async function updateTransaction(
  id: string,
  payload: Partial<TransactionPayload>
): Promise<{ data: ApiTransaction }> {
  const { data } = await apiClient.put(`/api/transactions/${id}`, payload)
  return data
}

export async function deleteTransaction(id: string): Promise<void> {
  await apiClient.delete(`/api/transactions/${id}`)
}

export type BalanceScope = 'personal' | 'family'

export async function getSummary(month: string, scope: BalanceScope = 'personal'): Promise<ApiSummary> {
  const { data } = await apiClient.get('/api/transactions/summary', { params: { month, scope } })
  return data
}

export async function getBalanceAtMonth(year: number, month: number, scope: BalanceScope = 'personal'): Promise<{ balance: number }> {
  const { data } = await apiClient.get('/api/transactions/balance-at-month', { params: { year, month, scope } })
  return data
}

export async function getSummaryCards(year: number, month: number, scope: BalanceScope = 'personal'): Promise<{ balance: number; income: number; expenses: number; savingsRate: number }> {
  const { data } = await apiClient.get('/api/transactions/summary-cards', { params: { year, month, scope } })
  return data
}

export interface SeriesMonth {
  /** YYYY-MM */
  month: string
  income: number
  expense: number
  members?: { userId: string; name: string; income: number; expense: number }[]
  categories?: { name: string; color: string | null; type: 'income' | 'expense'; total: number }[]
}

/** Income and expenses per month for from..to (YYYY-MM, at most 24 months). */
export async function getMonthlySeries(
  from: string,
  to: string,
  scope: 'personal' | 'family' = 'personal',
  detail?: 'categories',
): Promise<{ family: boolean; months: SeriesMonth[] }> {
  const { data } = await apiClient.get('/api/transactions/monthly-series', { params: { from, to, scope, detail } })
  return data
}

export interface CategorySuggestion {
  categoryId: string
  source: 'rule' | 'history'
  matches?: number
}

/** Category for a typed description, from the user's rules or history (null = no idea). */
export async function fetchCategorySuggestion(
  q: string,
  type: 'expense' | 'income' = 'expense',
  signal?: AbortSignal,
): Promise<CategorySuggestion | null> {
  const { data } = await apiClient.get('/api/transactions/suggest-category', { params: { q, type }, signal })
  return (data as { data: CategorySuggestion | null }).data
}
