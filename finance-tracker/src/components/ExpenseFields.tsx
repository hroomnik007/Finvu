import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import { Check, Plus, X } from 'lucide-react'
import { useCategories } from '../hooks/useCategories'
import { useCategoriesByUsage, useRecentExpenses } from '../hooks/useCategoryUsage'
import { useCategorySuggestion } from '../hooks/useCategorySuggestion'
import { useFormatters } from '../hooks/useFormatters'
import { useTags } from '../hooks/useTags'
import { useTransfers } from '../hooks/useTransfers'
import type { SharedBudget } from '../hooks/useSharedBudgets'
import { withTyped } from '../hooks/useSharedBudgets'
import { useTranslation } from '../i18n'
import { parseAmountInput } from '../utils/amountInput'
import type { ExpenseForm } from '../utils/expenseForm'
import { nameSuggestions } from '../utils/nameSuggestions'
import { AmountEntry } from './AmountEntry'
import { BudgetPreview } from './BudgetPreview'
import { CategoryCircle, CategoryPicker } from './CategoryPicker'
import { DateInput } from './DateInput'
import { NameField } from './NameField'
import { SuggestedCategoryHint } from './SuggestedCategoryHint'
import { TagPicker } from './TagPicker'
import { TransferToggle } from './Transfer'

/**
 * Fields of the one-off expense form (add on every page, edit, edit in
 * Hľadať). Change the `key` for the next expense: suggestions start afresh.
 */
export function ExpenseFields({ form, setForm, editing, originalCategoryId, budget, focusAmount }: {
  form: ExpenseForm
  setForm: Dispatch<SetStateAction<ExpenseForm>>
  /** An existing expense: no suggestions, its amount is already in the budget */
  editing?: boolean
  originalCategoryId?: string
  /** The limit of the picked category, shown with the typed amount */
  budget?: { categoryName: string; spent: number; limit: number; shared?: SharedBudget }
  /** The next expense of several: straight to its amount */
  focusAmount?: boolean
}) {
  const { t } = useTranslation()
  const { categories } = useCategories()
  const quickCategories = useCategoriesByUsage(categories, originalCategoryId)
  const recent = useRecentExpenses()
  const { tags } = useTags()
  const { canTransfer } = useTransfers()
  const patch = (p: Partial<ExpenseForm>) => setForm(f => ({ ...f, ...p }))
  const suggestion = useCategorySuggestion({
    text: form.note,
    active: !editing && form.newCategory === null,
    currentId: form.categoryId,
    validIds: quickCategories.map(c => c.id ?? ''),
    select: categoryId => patch({ categoryId }),
  })
  const names = editing ? [] : nameSuggestions(recent, form.note).map(s => {
    const category = quickCategories.find(c => c.id === s.categoryId)
    return { name: s.name, category }
  })

  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { if (focusAmount) ref.current?.querySelector('input')?.focus() }, [focusAmount])

  const typed = editing ? 0 : parseAmountInput(form.amount) ?? 0
  return (
    <>
      <div ref={ref}><AmountEntry value={form.amount} onValueChange={amount => patch({ amount })} /></div>
      <NameField
        label={t.expenses.variable.nameLabel} placeholder={t.expenses.variable.namePlaceholderShort}
        value={form.note} onChange={note => patch({ note })}
        suggestions={names}
        onPick={s => {
          if (!s.category?.id) { patch({ note: s.name }); return }
          suggestion.pickedManually()
          patch({ note: s.name, categoryId: s.category.id, newCategory: null })
        }}
      />
      <SuggestedCategoryHint name={quickCategories.find(c => c.id === suggestion.suggestedId)?.name} />

      {form.transfer ? null : form.newCategory === null ? (
        <CategoryPicker
          categories={quickCategories} selectedId={form.categoryId}
          onPick={categoryId => { suggestion.pickedManually(); patch({ categoryId }) }}
          extra={<CategoryCircle icon={Plus} label={t.expenses.variable.newCategory} selected={false} onClick={() => patch({ newCategory: '' })} />}
        />
      ) : (
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            type="text"
            placeholder={t.expenses.variable.newCategoryName}
            value={form.newCategory}
            onChange={e => patch({ newCategory: e.target.value })}
            style={{ flex: 1, minWidth: 0, background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 14, padding: '11px 14px', color: 'var(--aurora-hi)', fontSize: 13, fontFamily: "'Manrope', sans-serif", outline: 'none' }}
          />
          <button
            type="button" className="hit-44" aria-label={t.common.cancel} title={t.common.cancel}
            onClick={() => patch({ newCategory: null })}
            style={{ width: 38, borderRadius: 12, border: '1px solid transparent', background: 'var(--aurora-glass)', color: 'var(--aurora-lo)', cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {budget && !form.transfer && budget.limit > 0 && (
        <BudgetPreview name={budget.categoryName} spent={budget.spent + typed} limit={budget.limit} showAfter={typed > 0} shared={budget.shared && withTyped(budget.shared, typed)} />
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <DateInput compact quick value={form.date} onChange={date => patch({ date })} />
        {(canTransfer || form.transfer) && <TransferToggle value={form.transfer} onChange={transfer => patch({ transfer })} />}
      </div>
      {!form.transfer && <TagPicker tags={tags} value={form.tagId} onChange={tagId => patch({ tagId })} />}
    </>
  )
}

export interface AddedExpense { key: string; label: string; amount: number }

/** What "Uložiť a pokračovať" has saved since the form opened. */
export function AddedSoFar({ items }: { items: AddedExpense[] }) {
  const { formatAmount } = useFormatters()
  if (items.length === 0) return null
  return (
    <div role="status" className="added-so-far">
      <Check size={16} strokeWidth={2.4} aria-hidden style={{ flexShrink: 0 }} />
      <span>{items.map(i => `${i.label} ${formatAmount(i.amount)}`.trim()).join(', ')}</span>
      {items.length > 1 && <b>{formatAmount(items.reduce((s, i) => s + i.amount, 0))}</b>}
    </div>
  )
}
