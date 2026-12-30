import { useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { useCategories } from '../hooks/useCategories'
import { useIncomes } from '../hooks/useIncomes'
import { useSaveFeedback } from '../hooks/useSaveFeedback'
import { useUndoableDelete } from '../hooks/useUndoableDelete'
import { useVariableExpenses } from '../hooks/useVariableExpenses'
import { useTranslation } from '../i18n'
import type { ApiTransaction } from '../types'
import { decimalSeparator, formatAmountInput } from '../utils/amountInput'
import { missingHint, missingIn, toExpense, type ExpenseForm } from '../utils/expenseForm'
import { AmountEntry } from './AmountEntry'
import { CompactModal } from './CompactModal'
import { DateInput } from './DateInput'
import { ExpenseFields } from './ExpenseFields'
import { NameField } from './NameField'

/** Edit form of a one-off expense or income found in Hľadať, without leaving the results. */
export function EditTransactionDialog({ tx, onClose, onChanged }: { tx: ApiTransaction; onClose: () => void; onChanged: () => Promise<unknown> }) {
  const { t, locale } = useTranslation()
  const [year, month] = tx.date.split('-').map(Number)
  const { updateVariableExpense, deleteVariableExpense } = useVariableExpenses(month, year)
  const { updateIncome, deleteIncome } = useIncomes(month, year)
  const { addCategory } = useCategories()
  const feedback = useSaveFeedback()
  const undoableDelete = useUndoableDelete()
  const income = tx.type === 'income'
  const [form, setForm] = useState<ExpenseForm>(() => ({
    amount: formatAmountInput(tx.amount, decimalSeparator(locale)), categoryId: tx.categoryId ?? '', note: tx.description ?? '',
    date: tx.date, tagId: tx.tagId ?? '', transfer: !!tx.isTransfer, newCategory: null,
  }))
  const missing = income ? missingIn({ ...form, transfer: true }) ?? (form.note.trim() ? null : 'name') : missingIn(form)

  const save = async () => {
    try {
      if (income) {
        await updateIncome(tx.id, { amount: toExpense(form, '').amount, label: form.note.trim(), date: form.date, recurring: false, transfer: form.transfer })
      } else {
        let categoryId = form.categoryId
        if (!form.transfer && form.newCategory !== null) {
          categoryId = await addCategory({ name: form.newCategory.trim(), color: '#64748b', icon: '📦', type: 'expense' })
          setForm(f => ({ ...f, categoryId, newCategory: null }))
        }
        await updateVariableExpense(tx.id, toExpense(form, categoryId))
      }
      await onChanged()
      onClose()
      feedback.saved()
    } catch (err) {
      feedback.failed(err)
    }
  }
  const remove = () => {
    onClose()
    undoableDelete(tx.id, async () => {
      await (income ? deleteIncome(tx.id) : deleteVariableExpense(tx.id))
      await onChanged()
    })
  }

  return (
    <CompactModal
      open onClose={onClose}
      icon={income ? ArrowUp : ArrowDown}
      iconColor={income ? 'var(--aurora-in)' : 'var(--aurora-out)'}
      iconBg={`color-mix(in srgb, var(${income ? '--aurora-in' : '--aurora-out'}) 16%, transparent)`}
      title={income ? t.income.editTitle : t.expenses.variable.editTitle}
      submitLabel={t.common.saveChanges}
      onSubmit={save}
      onDelete={remove}
      submitDisabled={missing !== null}
      submitHint={missingHint(missing, t)}
    >
      {income ? (
        <>
          <AmountEntry value={form.amount} onValueChange={amount => setForm(f => ({ ...f, amount }))} />
          <NameField label={t.income.nameLabel} placeholder={t.income.descriptionPlaceholder} value={form.note} onChange={note => setForm(f => ({ ...f, note }))} />
          <DateInput compact value={form.date} onChange={date => setForm(f => ({ ...f, date }))} />
        </>
      ) : (
        <ExpenseFields form={form} setForm={setForm} editing originalCategoryId={tx.categoryId ?? undefined} />
      )}
    </CompactModal>
  )
}
