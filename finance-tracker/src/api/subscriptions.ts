import { apiClient } from './client'

export interface SubscriptionSuggestion {
  key: string
  name: string
  amount: number
  dayOfMonth: number
  categoryId: string | null
  occurrences: number
  lastDate: string
  nextDate: string
}

/** A monthly fixed expense charged at another amount in the statement (N1) */
export interface PriceChange {
  key: string
  fixedLabel: string
  oldAmount: number
  newAmount: number
  date: string
}

export interface SubscriptionFindings { suggestions: SubscriptionSuggestion[]; priceChanges: PriceChange[] }

export async function fetchSubscriptionSuggestions(): Promise<SubscriptionFindings> {
  const res = await apiClient.get<{ data: SubscriptionSuggestion[]; priceChanges?: PriceChange[] }>('/api/subscriptions/suggestions')
  return { suggestions: res.data.data, priceChanges: res.data.priceChanges ?? [] }
}

export async function dismissSubscription(key: string): Promise<void> {
  await apiClient.post('/api/subscriptions/dismissals', { key })
}
