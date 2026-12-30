// Option lists for the Settings page.

// ── Constants ─────────────────────────────────────────────────────────────────

const CURRENCY_OPTIONS = [
  { value: 'EUR', symbol: '€' },
  { value: 'USD', symbol: '$' },
  { value: 'GBP', symbol: '£' },
  { value: 'CZK', symbol: 'Kč' },
  { value: 'HUF', symbol: 'Ft' },
  { value: 'PLN', symbol: 'zł' },
]

export function currencyOptions(locale: string) {
  let names: Intl.DisplayNames | null = null
  try { names = new Intl.DisplayNames([locale], { type: 'currency' }) } catch { names = null }
  return CURRENCY_OPTIONS.map(c => {
    const name = names?.of(c.value) ?? c.value
    return { value: c.value, label: `${c.symbol} ${name.charAt(0).toUpperCase()}${name.slice(1)}` }
  })
}

// The letters follow the language (sk "DD.MM.RRRR"); the stored value never changes
const YEAR_LETTER: Record<string, string> = { sk: 'R', cs: 'R', pl: 'R' }
export function dateFormatOptions(locale: string): { value: string; label: string }[] {
  const y = (YEAR_LETTER[locale.slice(0, 2)] ?? 'Y').repeat(4)
  return ['DD.MM.YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY'].map(value => ({ value, label: value.replace('YYYY', y) }))
}

// Button colours that never read as a status: green, orange and red mean
// income / near the limit / over it elsewhere in the app. A colour picked
// before stays applied; it just is no longer offered.
export const ACCENT_COLORS = [
  { name: 'colorInk', value: 'ink' },
  { name: 'colorBlue', value: '#3B82F6' },
  { name: 'colorViolet', value: '#7C3AED' },
  { name: 'colorTeal', value: '#0891B2' },
] as const

// Revolut-style page background tints — separate palette per theme since a
// color tuned for a dark page reads muddy/washed-out on a light one. Each
// dark-mode value is the corner "glow" color of a radial gradient (see
// utils/theme.ts backgroundImage()); hex values measured from the Revolut
// reference screenshots.
export const BACKGROUND_COLORS_DARK = [
  { name: 'Graphite', value: '#0A0A0C' },
  { name: 'Navy', value: '#002041' },
  { name: 'Rust', value: '#411800' },
  { name: 'Forest', value: '#0B342E' },
  { name: 'Teal', value: '#003541' },
  { name: 'Violet', value: '#24132D' },
  { name: 'Black', value: '#000000' },
]

export const BACKGROUND_COLORS_LIGHT = [
  { name: 'Grey', value: '#EFEFF2' },
  { name: 'Sky', value: '#DAEAFA' },
  { name: 'Peach', value: '#FAE7DC' },
  { name: 'Mint', value: '#C3DCD7' },
  { name: 'Teal', value: '#D7EFF4' },
  { name: 'Lavender', value: '#F6F1FB' },
  { name: 'Cream', value: '#F7F7F7' },
]
