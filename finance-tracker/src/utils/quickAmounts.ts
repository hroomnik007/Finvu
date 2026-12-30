/** Three deposits to pick from: around what the goal needs each month, never over what is missing. */
export function quickAmounts(missing: number, monthly: number): number[] {
  const wanted = monthly > 0 ? [50, Math.ceil(monthly), 250] : [20, 50, 100]
  const cents = Math.round(missing * 100) / 100
  return [...new Set(wanted.map(a => Math.min(a, cents)))].filter(a => a > 0).sort((a, b) => a - b)
}
