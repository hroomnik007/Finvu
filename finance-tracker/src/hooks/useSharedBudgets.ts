import { useCallback, useMemo } from 'react'
import { useAuth } from '../context/AuthContext'
import type { Category } from '../types'
import type { MemberShare } from '../components/CategoryBudget'
import { isFixedExpenseDue, useFixedExpenses } from './useFixedExpenses'
import { useVariableExpenses } from './useVariableExpenses'
import { useBudgetStatus } from './useBudgetStatus'
import { useHousehold } from './useHousehold'

/** A shared category's common limit against what the whole family spent in it. */
export interface SharedBudget { spent: number; limit: number; percentage: number; split: MemberShare[] }

const ME_COLOR = '#60A5FA'
const OTHERS = ['#C084FC', '#34D399', '#FBBF24', '#F472B6']
const key = (n?: string | null) => (n ?? '').trim().toLowerCase()

/**
 * Shared categories measured against their common limit, with who spent how much.
 * Used by Kategórie, the Variabilné budget panel and the add forms, so a shared
 * limit has the same state everywhere (rows paired by category name; a row
 * without an owner is the user's).
 */
export function useSharedBudgets(categories: Category[], month: number, year: number) {
  const { user } = useAuth()
  const sharingOn = !!user?.household_enabled
  const { variableExpenses } = useVariableExpenses(month, year, 'family')
  const { fixedExpenses } = useFixedExpenses(month, year, 'family')
  const { members } = useHousehold()
  const me = user?.id ?? ''

  const shared = useMemo(() => (sharingOn ? categories.filter(c => c.shared) : []), [sharingOn, categories])
  const familyStatuses = useBudgetStatus({ categories: shared, variableExpenses, fixedExpenses, month, year, family: true })

  const familySplit = useMemo(() => {
    const byCat = new Map<string, Map<string, number>>()
    const add = (cat: string | null | undefined, owner: string, amount: number) => {
      const m = byCat.get(key(cat)) ?? new Map<string, number>()
      m.set(owner, (m.get(owner) ?? 0) + amount)
      byCat.set(key(cat), m)
    }
    for (const v of variableExpenses) add(v.categoryName, v.created_by ?? me, v.amount)
    for (const f of fixedExpenses) {
      if (isFixedExpenseDue(f.dayOfMonth, month, year)) add(f.categoryName, f.ownerId ?? me, f.amount)
    }
    const people = [...members].sort((a, b) => Number(b.id === me) - Number(a.id === me))
    return (cat: Pick<Category, 'name'>): MemberShare[] => {
      const m = byCat.get(key(cat.name))
      return people.map((p, i) => ({
        id: p.id, name: p.name, me: p.id === me, amount: m?.get(p.id) ?? 0,
        color: p.id === me ? ME_COLOR : OTHERS[(i - 1 + OTHERS.length) % OTHERS.length],
      }))
    }
  }, [variableExpenses, fixedExpenses, members, me, month, year])

  const sharedBudgetOf = useCallback((categoryId?: string | null): SharedBudget | undefined => {
    const st = familyStatuses.find(b => b.categoryId === categoryId)
    if (!st) return undefined
    const split = familySplit({ name: st.categoryName })
    return split.length > 1 ? { spent: st.spent, limit: st.limit, percentage: st.percentage, split } : undefined
  }, [familyStatuses, familySplit])

  return { familyStatuses, familySplit, sharedBudgetOf }
}

/** The shared budget with an amount being typed added to the user's own part. */
export function withTyped(b: SharedBudget, amount: number): SharedBudget {
  const spent = b.spent + amount
  return { ...b, spent, percentage: (spent / b.limit) * 100, split: b.split.map(m => (m.me ? { ...m, amount: m.amount + amount } : m)) }
}
