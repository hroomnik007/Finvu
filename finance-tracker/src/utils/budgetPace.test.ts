import { describe, expect, it } from 'vitest'
import { budgetPace } from './budgetPace'
import type { Category } from '../types'

const cat = (id: string, name: string, shared = false) => ({ id, name, shared }) as Category
const base = { day: 15, daysInMonth: 30 }

describe('budgetPace', () => {
  it('spreads a limit without fixed payments evenly', () => {
    expect(budgetPace({ ...base, statuses: [{ categoryId: 'a', limit: 300 }], categories: [cat('a', 'Jedlo')], monthFixed: [], dueFixed: [] })).toBe(150)
  })
  it('counts fixed payments once they are due, not by the day', () => {
    const rent = { categoryId: 'a', amount: 200 }
    const args = { ...base, statuses: [{ categoryId: 'a', limit: 300 }], categories: [cat('a', 'Bývanie')], monthFixed: [rent] }
    expect(budgetPace({ ...args, dueFixed: [] })).toBe(50)
    expect(budgetPace({ ...args, dueFixed: [rent] })).toBe(250)
  })
  it('pairs a shared category by name in the family view only', () => {
    const theirs = { categoryId: 'b', categoryName: 'Bývanie', amount: 100 }
    const args = { ...base, statuses: [{ categoryId: 'a', limit: 100 }], categories: [cat('a', 'Bývanie', true)], monthFixed: [theirs], dueFixed: [theirs] }
    expect(budgetPace({ ...args, family: true })).toBe(100)
    expect(budgetPace(args)).toBe(50)
  })
})
