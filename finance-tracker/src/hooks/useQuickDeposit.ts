import { useState } from 'react'
import { addDeposit, deleteDeposit } from '../api/savings'
import { showErrorToast, showToast } from '../lib/toastStore'
import { apiErrorMessage } from '../utils/apiError'
import { useFormatters } from './useFormatters'
import { useTranslation } from '../i18n'
import type { SavingsGoal } from '../types'

/** A deposit without opening the goal: never more than is missing, with "Späť" in the toast. */
export function useQuickDeposit(onChanged: () => Promise<unknown>) {
  const { t } = useTranslation()
  const { formatAmount } = useFormatters()
  const [busy, setBusy] = useState(false)

  async function deposit(goal: SavingsGoal, wanted: number): Promise<boolean> {
    const amount = Math.min(wanted, Math.round((goal.targetAmount - goal.savedAmount) * 100) / 100)
    if (busy || !goal.id || amount <= 0) return false
    const goalId = goal.id
    setBusy(true)
    try {
      const { deposit: saved } = await addDeposit(goalId, amount)
      await onChanged()
      showToast(t.savings.quickDone.replace('{amount}', formatAmount(amount)).replace('{name}', goal.name), {
        variant: 'success',
        action: {
          label: t.common.undo,
          onAction: async () => {
            try { await deleteDeposit(goalId, saved.id); await onChanged() } catch (err) { showErrorToast(apiErrorMessage(err, t.common.saveFailed, t)) }
          },
        },
      })
      return true
    } catch (err) {
      showErrorToast(apiErrorMessage(err, t.common.saveFailed, t))
      return false
    } finally {
      setBusy(false)
    }
  }
  return { deposit, busy }
}
