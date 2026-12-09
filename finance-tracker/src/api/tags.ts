import { apiClient } from './client'
import type { Tag } from '../types'

export interface TagInput {
  name: string
  color?: string | null
  budget?: number | null
}

export async function getTags(): Promise<Tag[]> {
  const { data } = await apiClient.get('/api/tags')
  return (data as { data: Tag[] }).data
}

export async function createTag(input: TagInput): Promise<Tag> {
  const { data } = await apiClient.post('/api/tags', input)
  return (data as { data: Tag }).data
}

export async function updateTag(id: string, input: Partial<TagInput>): Promise<Tag> {
  const { data } = await apiClient.patch(`/api/tags/${id}`, input)
  return (data as { data: Tag }).data
}

export async function deleteTag(id: string): Promise<void> {
  await apiClient.delete(`/api/tags/${id}`)
}
