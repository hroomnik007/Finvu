import { apiClient } from './client'

export interface AchievementState {
  key: string
  unlocked: boolean
  unlockedAt: string | null
  /** Only a locked, countable achievement has it (days in a row, entries in one day, days since sign-up). */
  progress?: { current: number; target: number }
}

export function getAchievements(): Promise<{ data: AchievementState[] }> {
  return apiClient.get<{ data: AchievementState[] }>('/api/achievements').then(r => r.data)
}
