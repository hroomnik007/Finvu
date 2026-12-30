import { defaultEntryDate } from './entryDefaults'
import { parseAmountInput } from './amountInput'
import type { VariableExpense } from '../types'
import type { Translations } from '../i18n/sk'

export interface ExpenseForm {
  amount: string
  categoryId: string
  note: string
  date: string
  /** Trip / project tag ('' = none) */
  tagId: string
  /** Transfer to another household member: no category, counts in no total */
  transfer: boolean
  /** Name of a category being created with the expense; null = one of the existing ones */
  newCategory: string | null
}

export const emptyExpense = (month: number, year: number): ExpenseForm =>
  ({ amount: '', categoryId: '', note: '', date: defaultEntryDate(month, year), tagId: '', transfer: false, newCategory: null })

/** "Uložiť a pokračovať": several expenses at once are usually from the same day or trip. */
export const nextExpense = (saved: ExpenseForm): ExpenseForm =>
  ({ ...saved, amount: '', categoryId: '', note: '', transfer: false, newCategory: null })

/** What is still missing before it can be saved. */
export function missingIn(f: ExpenseForm): 'amount' | 'name' | 'category' | null {
  if (!((parseAmountInput(f.amount) ?? 0) > 0)) return 'amount'
  if (f.transfer) return null
  if (f.newCategory !== null) return f.newCategory.trim() ? null : 'name'
  return f.categoryId ? null : 'category'
}

export const missingHint = (missing: ReturnType<typeof missingIn>, t: Translations): string | undefined =>
  missing === 'amount' ? t.common.needAmount : missing === 'name' ? t.common.needName : missing ? t.common.needCategory : undefined

export function toExpense(f: ExpenseForm, categoryId: string): Omit<VariableExpense, 'id'> {
  return {
    amount: parseAmountInput(f.amount) ?? 0,
    categoryId: f.transfer ? '' : categoryId,
    note: f.note,
    date: f.date,
    tagId: f.transfer ? null : f.tagId || null,
    transfer: f.transfer,
  }
}
