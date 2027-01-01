import type { Category } from '../types'

/**
 * One rule for every budget bar, percentage and card tint in the app:
 * - `over`    — past the limit, by a cent or more (red)
 * - `near`    — from NEAR_LIMIT_PCT up to and including the limit (amber)
 * - `planned` — the limit is made only of the category's fixed payments and
 *               exactly that much was spent: paid as planned, nothing to warn about
 * - `ok`      — everything else
 */
export type BudgetLevel = 'ok' | 'near' | 'over' | 'planned'

export const NEAR_LIMIT_PCT = 85

const cents = (n: number) => Math.round(n * 100)

/**
 * The category's limit is exactly its fixed payments (auto limit without a
 * reserve). Shared categories carry the household's fixed total and reserve.
 */
export function limitIsFixedOnly(cat: Pick<Category, 'autoLimit' | 'limitReserve' | 'shared' | 'sharedFixedTotal' | 'sharedReserve'> | undefined): boolean {
  if (!cat) return false
  if (cat.shared && cat.sharedFixedTotal != null) return cat.sharedFixedTotal > 0 && !cat.sharedReserve
  return !!cat.autoLimit && !cat.limitReserve
}

export function budgetLevel(spent: number, limit: number, fixedOnly = false): BudgetLevel {
  if (!(limit > 0)) return 'ok'
  if (fixedOnly && cents(spent) === cents(limit)) return 'planned'
  if (isPastLimit(spent, limit)) return 'over'
  if ((spent / limit) * 100 >= NEAR_LIMIT_PCT) return 'near'
  return 'ok'
}

/** Really past the limit, to the cent: a limit spent exactly was kept. Sums of
 *  amounts carry fractions of a cent, so never compare them with a limit directly. */
export function isPastLimit(spent: number, limit: number): boolean {
  return limit > 0 && cents(spent) > cents(limit)
}

/** limit − spent in whole cents: never "over by 0,00 €". */
export function leftOf(limit: number, spent: number): number {
  return (cents(limit) - cents(spent)) / 100
}

export const BUDGET_LEVEL_COLOR: Record<BudgetLevel, string> = {
  ok: 'var(--aurora-emerald)',
  near: 'var(--aurora-amber)',
  over: 'var(--aurora-over)',
  planned: 'var(--aurora-lo)',
}

const RANK: Record<BudgetLevel, number> = { over: 0, near: 1, ok: 2, planned: 3 }

/** Sort key: over first, then near, then the rest; within a level the fullest first. */
export function compareBudget<T extends { spent: number; limit: number; percentage: number }>(
  levelOf: (b: T) => BudgetLevel,
): (a: T, b: T) => number {
  return (a, b) => RANK[levelOf(a)] - RANK[levelOf(b)] || b.percentage - a.percentage || b.spent - a.spent
}
