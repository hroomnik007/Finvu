import { isPastLimit } from './budgetLevel'

/** One coloured piece of a category's ring or bar. */
export interface FigurePart { id: string; percent: number; color: string; opacity?: number }

/**
 * Spend against a limit in one colour. Past the limit the whole is the spend
 * and `limitAt` says where on it the limit was, the part up to it is paler.
 */
export function limitFigure(spent: number, limit: number, color: string): { parts: FigurePart[]; limitAt?: number } {
  if (!(limit > 0)) return { parts: [] }
  if (!isPastLimit(spent, limit)) return { parts: [{ id: 'spent', percent: Math.max(0, (spent / limit) * 100), color }] }
  const limitAt = (limit / spent) * 100
  return {
    parts: [{ id: 'limit', percent: limitAt, color, opacity: 0.55 }, { id: 'over', percent: 100 - limitAt, color }],
    limitAt,
  }
}

/** Who spent how much, in the members' colours; past the limit the spend is the whole. */
export function memberFigure(split: { id: string; amount: number; color: string }[], spent: number, limit: number): FigurePart[] {
  const whole = Math.max(spent, limit)
  if (!(whole > 0)) return []
  return split.filter(m => m.amount > 0).map(m => ({ id: m.id, percent: (m.amount / whole) * 100, color: m.color }))
}

/** A part of a total (no limit), in the category's own colour. */
export function shareFigure(amount: number, total: number, color: string): FigurePart[] {
  return [{ id: 'share', percent: total > 0 ? Math.min((amount / total) * 100, 100) : 0, color }]
}
