import { useCallback } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createTag, deleteTag, getTags, updateTag, type TagInput } from '../api/tags'
import { useAuth } from '../context/AuthContext'
import type { Tag } from '../types'

/** The user's trip / project tags with what was spent under each (N7). */
export function useTags() {
  const { isAuthenticated } = useAuth()
  const qc = useQueryClient()
  const { data: tags = [], isLoading } = useQuery<Tag[]>({
    queryKey: ['tags'],
    queryFn: getTags,
    enabled: isAuthenticated,
  })
  const invalidate = useCallback(() => Promise.all([
    qc.invalidateQueries({ queryKey: ['tags'] }),
    qc.invalidateQueries({ queryKey: ['variableExpenses'] }),
  ]), [qc])
  const add = useCallback(async (input: TagInput) => { const tag = await createTag(input); await invalidate(); return tag }, [invalidate])
  const update = useCallback(async (id: string, input: Partial<TagInput>) => { await updateTag(id, input); await invalidate() }, [invalidate])
  const remove = useCallback(async (id: string) => { await deleteTag(id); await invalidate() }, [invalidate])
  return { tags, isLoading, addTag: add, updateTag: update, deleteTag: remove }
}
