// Month pace (Variabilné): spending of the viewed month added up day by day,
// beside the previous month and the average of the last three.

interface DatedAmount { date: string; amount: number }

export interface PaceMonth {
  /** Days in that month */
  days: number
  rows: DatedAmount[]
}

/** Running total for each day of the month: [day 1, day 1–2, …]. */
export function cumulativeByDay(rows: DatedAmount[], days: number): number[] {
  const perDay = new Array<number>(days).fill(0)
  for (const r of rows) {
    const day = Number(r.date.slice(8, 10))
    if (day >= 1 && day <= days) perDay[day - 1] += r.amount
  }
  let sum = 0
  return perDay.map(v => (sum += v))
}

/** The line stretched to `days` days: a shorter month keeps its final total, a longer one ends with its own. */
function fitDays(line: number[], days: number): number[] {
  const out = Array.from({ length: days }, (_, i) => line[Math.min(i, line.length - 1)])
  out[days - 1] = line[line.length - 1]
  return out
}

export function averageLine(months: PaceMonth[], days: number): number[] {
  const lines = months.map(m => fitDays(cumulativeByDay(m.rows, m.days), days))
  return Array.from({ length: days }, (_, i) => lines.reduce((s, l) => s + l[i], 0) / lines.length)
}

export interface Pace {
  /** This month up to `day` */
  now: number[]
  /** The compared line for the whole month */
  base: number[]
  spent: number
  baseSpent: number
  /** Negative = less spent than in the comparison */
  diff: number
}

/**
 * The day of the compared month the figure reaches: its last day when the viewed
 * month is on its last day (fitDays ends there) or when it is the shorter one.
 */
export function comparedDay(day: number, days: number, comparedDays: number): number {
  return day >= days ? comparedDays : Math.min(day, comparedDays)
}

/** `day` = the last day that counts: today, or the last day of a past month. */
export function monthPace(rows: DatedAmount[], compared: PaceMonth[], day: number, days: number): Pace {
  const now = cumulativeByDay(rows, days).slice(0, day)
  const base = averageLine(compared, days)
  const spent = now[day - 1]
  const baseSpent = base[day - 1]
  // Cents: a rounding rest must not read as "0,00 € more"
  return { now, base, spent, baseSpent, diff: Math.round((spent - baseSpent) * 100) / 100 }
}
