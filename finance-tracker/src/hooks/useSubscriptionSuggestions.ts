import { useCallback } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { dismissSubscription, fetchSubscriptionSuggestions, type SubscriptionFindings } from '../api/subscriptions'
import { useAuth } from '../context/AuthContext'

export const SUBSCRIPTION_SUGGESTIONS_KEY = ['subscriptionSuggestions'] as const

export function useSubscriptionSuggestions(enabled = true) {
  const { isAuthenticated } = useAuth()
  const qc = useQueryClient()
  const { data } = useQuery({
    queryKey: SUBSCRIPTION_SUGGESTIONS_KEY,
    queryFn: fetchSubscriptionSuggestions,
    enabled: isAuthenticated && enabled,
    staleTime: 5 * 60_000,
  })
  // Array.isArray: a cache persisted before N1 held a bare list
  const suggestions = Array.isArray(data?.suggestions) ? data.suggestions : []
  const priceChanges = Array.isArray(data?.priceChanges) ? data.priceChanges : []

  // Hidden at once; the server remembers it for next time
  const dismiss = useCallback(async (key: string) => {
    qc.setQueryData<SubscriptionFindings>(SUBSCRIPTION_SUGGESTIONS_KEY, prev => prev && Array.isArray(prev.suggestions) ? {
      suggestions: prev.suggestions.filter(s => s.key !== key),
      priceChanges: (prev.priceChanges ?? []).filter(c => c.key !== key),
    } : prev)
    try {
      await dismissSubscription(key)
    } catch {
      await qc.invalidateQueries({ queryKey: SUBSCRIPTION_SUGGESTIONS_KEY })
    }
  }, [qc])

  return { suggestions, priceChanges, dismiss }
}
