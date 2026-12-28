/**
 * Integer percentages that always sum to exactly 100 (largest-remainder
 * method); plain rounding per value can land on 99 % or 101 %.
 */
export function wholePercents(values: number[]): number[] {
  const sum = values.reduce((s, v) => s + v, 0)
  if (sum <= 0) return values.map(() => 0)
  const raw = values.map(v => (v / sum) * 100)
  const result = raw.map(Math.floor)
  const remainder = 100 - result.reduce((a, b) => a + b, 0)
  raw
    .map((v, i) => ({ i, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac)
    .slice(0, remainder)
    .forEach(({ i }) => { result[i] += 1 })
  return result
}
