/** The first month with any data: tracking start, else the account's creation. */
export function firstMonthOf(user: { tracking_start_date?: string | null; createdAt?: string | null } | null | undefined): { year: number; month: number } {
  const src = user?.tracking_start_date ?? user?.createdAt
  const d = src ? new Date(src) : new Date()
  return { year: d.getFullYear(), month: d.getMonth() + 1 }
}

export function stepMonth(month: number, year: number, step: -1 | 1): { month: number; year: number } {
  if (step < 0) return month === 1 ? { month: 12, year: year - 1 } : { month: month - 1, year }
  return month === 12 ? { month: 1, year: year + 1 } : { month: month + 1, year }
}

/** Sortable number of a month, to tell which of two is later. */
export const monthIndex = (month: number, year: number) => year * 12 + month
