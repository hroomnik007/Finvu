import { useCallback } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getActivity, getMonthlyStats, getMyHousehold } from '../api/households'
import { getSummaryCards } from '../api/transactions'
import { useAuth } from '../context/AuthContext'
import type { HouseholdData, HouseholdMember } from '../api/households'

export function householdQueryKey() {
  return ['household'] as const
}

export async function fetchHouseholdData(): Promise<HouseholdData | null> {
  try {
    return await getMyHousehold()
  } catch {
    return null
  }
}

/** Rows per request of the activity feed; the next page loads on scroll. */
export const ACTIVITY_PAGE = 50

export const householdMonthKey = (householdId: number, month: number, year: number) => ['householdMonth', householdId, year, month] as const

/** Everything the Domácnosť page shows for one month. */
export async function fetchHouseholdMonth(householdId: number, month: number, year: number) {
  const [household, stats, activity, cards] = await Promise.all([
    getMyHousehold(),
    getMonthlyStats(householdId, month, year),
    getActivity(householdId, month, year, ACTIVITY_PAGE, 0),
    // Same cumulative balance source as the Dashboard "Rodinné" Hero — the
    // balance carries across months instead of resetting each month.
    getSummaryCards(year, month, 'family').catch(() => null),
  ])
  return { household, stats, activity, cards }
}
export type HouseholdMonth = Awaited<ReturnType<typeof fetchHouseholdMonth>>

export function useHousehold() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const enabled = !!(user?.household_enabled && user?.household_id)

  const { data: household = null } = useQuery({
    queryKey: householdQueryKey(),
    queryFn: fetchHouseholdData,
    enabled,
  })

  const members: HouseholdMember[] = household?.members ?? []

  const reload = useCallback(() =>
    qc.invalidateQueries({ queryKey: householdQueryKey() }), [qc])

  return { household, members, reload }
}
