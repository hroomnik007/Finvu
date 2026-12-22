import { useCallback } from 'react'
import { useAuth } from '../context/AuthContext'
import { useTranslation } from '../i18n'
import { useHousehold } from './useHousehold'

/** Transfers between household members (A5): who may enter them and how a row reads. */
export function useTransfers() {
  const { user } = useAuth()
  const { members } = useHousehold()
  const { t } = useTranslation()
  const canTransfer = !!user?.household_enabled && members.length > 1

  // "Danka → Peter": only in a household of two is the other side known
  const transferDirection = useCallback((type: 'expense' | 'income', ownerId?: string | null): string => {
    const owner = members.find(m => m.id === (ownerId || user?.id))
    const other = members.length === 2 ? members.find(m => m !== owner) : undefined
    if (!owner || !other) return t.household.transfer
    return type === 'expense' ? `${owner.name} → ${other.name}` : `${other.name} → ${owner.name}`
  }, [members, user?.id, t])
  const transferNote = useCallback((type: 'expense' | 'income', ownerId?: string | null) =>
    `${transferDirection(type, ownerId)} · ${t.household.transferNote}`, [transferDirection, t])

  return { canTransfer, transferNote }
}
