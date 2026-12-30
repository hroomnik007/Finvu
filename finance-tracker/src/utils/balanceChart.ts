/** Months of the balance card's chart and its scale. Keys are YYYY-MM. */
export const CHART_MONTHS = 6

export const monthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`

function addMonths(key: string, n: number): string {
  const [y, m] = key.split('-').map(Number)
  const i = y * 12 + (m - 1) + n
  return monthKey(Math.floor(i / 12), (i % 12) + 1)
}

/**
 * Six months ending with the current one, so a tap on a bar does not move the
 * others; a month outside that window (older or still to come) ends its own six.
 */
export function chartMonths(viewed: string, current: string): string[] {
  const end = viewed <= current && viewed >= addMonths(current, 1 - CHART_MONTHS) ? current : viewed
  return Array.from({ length: CHART_MONTHS }, (_, i) => addMonths(end, i + 1 - CHART_MONTHS))
}

/** The axis maximum: the next 1, 2, 3, 4, 5, 6 or 8 × 10ⁿ at or above the highest bar. */
export function axisTop(max: number): number {
  if (!(max > 0)) return 100
  const unit = 10 ** Math.floor(Math.log10(max))
  const step = [1, 2, 3, 4, 5, 6, 8, 10].find(s => s * unit >= max) ?? 10
  return step * unit
}
