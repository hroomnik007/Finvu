/**
 * Day intensity for the spending heatmap (Dashboard) and the payment calendar
 * (Fixné výdavky): small < 20, medium < 100, large ≥ 100 of the day's total.
 * One hue in three strengths (--heat-1..3 in index.css), so a darker day
 * always means more money.
 */
export type HeatLevel = 1 | 2 | 3

export const HEAT_LARGE_FROM = 100
const HEAT_MEDIUM_FROM = 20

export function heatLevel(amount: number): HeatLevel {
  if (amount >= HEAT_LARGE_FROM) return 3
  if (amount >= HEAT_MEDIUM_FROM) return 2
  return 1
}

export const heatBg = (level: HeatLevel): string => `var(--heat-${level})`

/** Day number on a filled cell: white on the strongest step, theme ink otherwise. */
export const heatInk = (level: HeatLevel): string => (level === 3 ? 'var(--heat-ink-strong)' : 'var(--heat-ink)')

/** Where the medium and large steps start for one month of day totals. */
export interface HeatThresholds { medium: number; large: number }

/**
 * Steps from the user's own month (Dashboard heatmap), so an ordinary 40 € day
 * and a 60 € day no longer share one colour. Six or more days with spending:
 * thirds of those days. Fewer: share of the month's biggest day (40 % / 75 %).
 * Rounded to whole units so the legend reads "do 23 €", not "do 23,17 €".
 */
export function heatThresholds(dayTotals: number[]): HeatThresholds {
  const spent = dayTotals.filter(a => a > 0).sort((a, b) => a - b)
  if (spent.length === 0) return { medium: HEAT_MEDIUM_FROM, large: HEAT_LARGE_FROM }
  let medium: number
  let large: number
  if (spent.length >= 6) {
    medium = spent[Math.floor(spent.length / 3)]
    large = spent[Math.floor((spent.length * 2) / 3)]
  } else {
    const max = spent[spent.length - 1]
    medium = max * 0.4
    large = max * 0.75
  }
  medium = Math.max(1, Math.round(medium))
  large = Math.max(medium + 1, Math.round(large))
  return { medium, large }
}

export function heatLevelIn(amount: number, th: HeatThresholds): HeatLevel {
  if (amount >= th.large) return 3
  if (amount >= th.medium) return 2
  return 1
}
