// The month (or year) being looked at survives a reload of the page. Session
// only: the app opened anew starts with the current month again.
const MONTH_KEY = 'finvu_month_pick'
const YEAR_KEY = 'finvu_year_pick'

export interface MonthPick<P extends string = string> { page: P; month: number; year: number }

const isYear = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 2000 && (v as number) <= 2100

/** The stored pick when it belongs to `page`, otherwise nothing. */
export function parseMonthPick<P extends string>(raw: string | null, page: P): MonthPick<P> | null {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<MonthPick> | null
    if (!v || v.page !== page || !isYear(v.year) || !Number.isInteger(v.month) || v.month! < 1 || v.month! > 12) return null
    return { page, month: v.month!, year: v.year }
  } catch { return null }
}

const read = (key: string) => { try { return sessionStorage.getItem(key) } catch { return null } }
const write = (key: string, value: string | null) => {
  try { if (value === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, value) } catch { /* private mode */ }
}

export const loadMonthPick = <P extends string>(page: P) => parseMonthPick(read(MONTH_KEY), page)
export const saveMonthPick = (pick: MonthPick | null) => write(MONTH_KEY, pick && JSON.stringify(pick))

export function loadYearPick(current: number): number {
  const year = Number(read(YEAR_KEY))
  return isYear(year) && year <= current ? year : current
}
export const saveYearPick = (year: number | null) => write(YEAR_KEY, year === null ? null : String(year))
