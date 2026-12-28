export const CHIP_WIDTH = 76
export const CHIP_GAP = 4

/** Width of a chip so that as many whole chips as fit fill `row` exactly. */
export function wholeChipWidth(row: number): number {
  const n = Math.floor((row + CHIP_GAP) / (CHIP_WIDTH + CHIP_GAP))
  return n > 0 ? (row - (n - 1) * CHIP_GAP) / n : CHIP_WIDTH
}
