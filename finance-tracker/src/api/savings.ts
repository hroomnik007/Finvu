import { apiClient } from './client'
import type { ApiSavingsGoal, Deposit } from '../types'
import { announceAchievementUnlocks } from '../utils/achievementEvents'
import { postIdempotent, type IdempotentOptions } from './idempotency'

export interface SavingsGoalPayload {
  name: string
  targetAmount: number
  savedAmount?: number
  deadline?: string | null
  icon?: string
  color?: string
  note?: string | null
}

export async function getSavingsGoals(): Promise<{ data: ApiSavingsGoal[] }> {
  const { data } = await apiClient.get('/api/savings')
  return data as { data: ApiSavingsGoal[] }
}

export async function createSavingsGoal(payload: SavingsGoalPayload, opts: IdempotentOptions = {}): Promise<{ data: ApiSavingsGoal }> {
  const { data } = await postIdempotent<{ data: ApiSavingsGoal; newlyUnlockedAchievements?: unknown }>(apiClient.post, '/api/savings', payload, opts)
  announceAchievementUnlocks(data.newlyUnlockedAchievements)
  return data as { data: ApiSavingsGoal }
}

export async function updateSavingsGoal(
  id: string,
  payload: Partial<SavingsGoalPayload>,
): Promise<{ data: ApiSavingsGoal }> {
  const { data } = await apiClient.patch(`/api/savings/${id}`, payload)
  return data as { data: ApiSavingsGoal }
}

export async function deleteSavingsGoal(id: string): Promise<void> {
  await apiClient.delete(`/api/savings/${id}`)
}

export async function pauseSavingsGoal(id: string): Promise<{ data: ApiSavingsGoal }> {
  const { data } = await apiClient.patch(`/api/savings/${id}/pause`)
  return data as { data: ApiSavingsGoal }
}

export async function resumeSavingsGoal(id: string): Promise<{ data: ApiSavingsGoal }> {
  const { data } = await apiClient.patch(`/api/savings/${id}/resume`)
  return data as { data: ApiSavingsGoal }
}

export async function archiveSavingsGoal(id: string, archived: boolean): Promise<void> {
  await apiClient.patch(`/api/savings/${id}/${archived ? 'archive' : 'unarchive'}`)
}

export async function listDeposits(goalId: string): Promise<Deposit[]> {
  const { data } = await apiClient.get(`/api/savings/${goalId}/deposits`)
  return (data as { data: Deposit[] }).data
}

export async function addDeposit(goalId: string, amount: number, opts: IdempotentOptions = {}): Promise<{ goal: ApiSavingsGoal; deposit: Deposit }> {
  const { data } = await postIdempotent<unknown>(apiClient.post, `/api/savings/${goalId}/deposits`, { amount }, opts)
  return (data as { data: { goal: ApiSavingsGoal; deposit: Deposit } }).data
}

export async function deleteDeposit(goalId: string, depositId: string): Promise<ApiSavingsGoal> {
  const { data } = await apiClient.delete(`/api/savings/${goalId}/deposits/${depositId}`)
  return (data as { data: ApiSavingsGoal }).data
}

// ── Shared goal (N4) ──────────────────────────────────────────────────────
export interface GoalInvite { goalId: string; name: string; icon: string | null; targetAmount: number; savedAmount: number; fromName: string }

export async function listGoalInvites(): Promise<GoalInvite[]> {
  const { data } = await apiClient.get('/api/savings/invites')
  return (data as { data: GoalInvite[] }).data
}

export async function inviteToGoal(goalId: string, userId: string): Promise<void> {
  await apiClient.post(`/api/savings/${goalId}/members`, { userId })
}

export async function acceptGoalInvite(goalId: string): Promise<void> {
  await apiClient.post(`/api/savings/${goalId}/accept`)
}

export async function declineGoalInvite(goalId: string): Promise<void> {
  await apiClient.post(`/api/savings/${goalId}/decline`)
}

/** The owner removes someone (or an invitation); a member passes their own id to leave */
export async function removeGoalMember(goalId: string, userId: string): Promise<void> {
  await apiClient.delete(`/api/savings/${goalId}/members/${userId}`)
}
