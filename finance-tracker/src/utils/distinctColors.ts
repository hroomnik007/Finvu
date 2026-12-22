/** Perceptual distance under which two slices look like the same colour. */
const MIN_DISTANCE = 20

type Lab = [number, number, number]

function hexToLab(hex: string): Lab | null {
  const m = /^#?([0-9a-f]{6})/i.exec(hex)
  if (!m) return null
  const n = parseInt(m[1], 16)
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map(v => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const f = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116)
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047)
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b)
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

function hslToHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l)
  const channel = (n: number) => {
    const k = (n + h / 30) % 12
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0')
  }
  return `#${channel(0)}${channel(8)}${channel(4)}`
}

// Mid tones only, readable on the dark and on the light theme
const CANDIDATES: { hex: string; lab: Lab }[] = [[0.75, 0.6], [0.6, 0.42], [0.45, 0.72]]
  .flatMap(([s, l]) => Array.from({ length: 24 }, (_, i) => hslToHex(i * 15, s, l)))
  .map(hex => ({ hex, lab: hexToLab(hex)! }))

const distance = (a: Lab, b: Lab) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/**
 * One colour per slice, none looking like another. The first item with a colour
 * keeps it; a repeated or too similar one gets the candidate farthest from every
 * colour already in the chart. Only for the chart: the stored colours stay.
 */
export function distinctColors(colors: string[]): string[] {
  const taken: Lab[] = []
  const result: (string | null)[] = colors.map(c => {
    const lab = hexToLab(c)
    if (!lab || taken.some(x => distance(x, lab) < MIN_DISTANCE)) return null
    taken.push(lab)
    return c
  })
  return result.map(c => {
    if (c) return c
    let best = CANDIDATES[0], bestGap = -1
    for (const cand of CANDIDATES) {
      const gap = Math.min(...taken.map(x => distance(x, cand.lab)), Infinity)
      if (gap > bestGap) { best = cand; bestGap = gap }
    }
    taken.push(best.lab)
    return best.hex
  })
}
