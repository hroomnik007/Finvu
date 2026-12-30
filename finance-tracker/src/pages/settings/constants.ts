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
