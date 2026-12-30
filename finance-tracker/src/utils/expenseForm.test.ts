import { describe, expect, it } from 'vitest'
import { emptyExpense, missingIn, nextExpense, toExpense } from './expenseForm'

const base = { ...emptyExpense(12, 2026), date: '2026-12-05' }

describe('expense form', () => {
  it('says what is missing, in the order of the form', () => {
    expect(missingIn(base)).toBe('amount')
    expect(missingIn({ ...base, amount: '0' })).toBe('amount')
    expect(missingIn({ ...base, amount: '5' })).toBe('category')
    expect(missingIn({ ...base, amount: '5', newCategory: ' ' })).toBe('name')
    expect(missingIn({ ...base, amount: '5', transfer: true })).toBeNull()
    expect(missingIn({ ...base, amount: '5', categoryId: 'a' })).toBeNull()
  })
  it('the next one keeps only the day and the tag', () => {
    expect(nextExpense({ ...base, amount: '5', categoryId: 'a', note: 'Lidl', tagId: 't' })).toEqual({ ...base, tagId: 't' })
  })
  it('a transfer has no category or tag', () => {
    expect(toExpense({ ...base, amount: '5,50', tagId: 't', transfer: true }, 'a')).toMatchObject({ amount: 5.5, categoryId: '', tagId: null, transfer: true })
  })
})
