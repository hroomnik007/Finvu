// Shared Intl-based formatting. Every amount and date shown in the UI should go
// through these (directly or via the useFormatters hook) so the active language
// and the user's currency are applied consistently.

const DEFAULT_LOCALE = 'sk-SK'
const DEFAULT_CURRENCY = 'EUR'

function moneyFormatter(locale: string, currency: string): Intl.NumberFormat {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 })
  } catch {
    return new Intl.NumberFormat(DEFAULT_LOCALE, { style: 'currency', currency: DEFAULT_CURRENCY, minimumFractionDigits: 2, maximumFractionDigits: 2 })
  }
}

// Rounds to cents and drops negative zero so -0.001 never renders as "-0,00 €".
function normalizeAmount(amount: number): number {
  const rounded = Math.round((Number.isFinite(amount) ? amount : 0) * 100) / 100
  return Object.is(rounded, -0) ? 0 : rounded
}

export function formatMoney(amount: number, locale: string = DEFAULT_LOCALE, currency: string = DEFAULT_CURRENCY): string {
  return moneyFormatter(locale, currency).format(normalizeAmount(amount))
}

/** Whole units, no cents ("23 €"): legends and rounded thresholds. */
export function formatMoneyWhole(amount: number, locale: string = DEFAULT_LOCALE, currency: string = DEFAULT_CURRENCY): string {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(Math.round(amount))
  } catch {
    return new Intl.NumberFormat(DEFAULT_LOCALE, { style: 'currency', currency: DEFAULT_CURRENCY, minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(Math.round(amount))
  }
}

/**
 * Splits a formatted amount into the large "main" part (sign, currency prefix,
 * integer digits) and the small "rest" (decimal separator, cents, currency suffix),
 * for hero numbers. E.g. sk-SK: "1 234" + ",56 €"; en-GB: "€1,234" + ".56".
 */
export function formatMoneyParts(amount: number, locale: string = DEFAULT_LOCALE, currency: string = DEFAULT_CURRENCY): { main: string; rest: string } {
  const parts = moneyFormatter(locale, currency).formatToParts(normalizeAmount(amount))
  const split = parts.findIndex(p => p.type === 'decimal')
  if (split === -1) return { main: parts.map(p => p.value).join(''), rest: '' }
  return {
    main: parts.slice(0, split).map(p => p.value).join('').trim(),
    rest: parts.slice(split).map(p => p.value).join(''),
  }
}

export function formatNumber(value: number, locale: string = DEFAULT_LOCALE, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(locale, options).format(value)
}

/** Whole percent in the language's own style: "8 %" (sk, cs), "8%" (en, pl, hu). Takes 8 for 8 %. */
export function formatPercent(value: number, locale: string = DEFAULT_LOCALE): string {
  return withDisplayMinus(new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(value / 100))
}

function toDate(value: string | Date): Date {
  if (value instanceof Date) return value
  // Plain YYYY-MM-DD is a calendar date: parse it as local midnight, not UTC.
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(value + 'T00:00:00') : new Date(value)
}

export function formatDateLocale(
  value: string | Date,
  locale: string = DEFAULT_LOCALE,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' },
): string {
  const d = toDate(value)
  if (Number.isNaN(d.getTime())) return typeof value === 'string' ? value : ''
  return new Intl.DateTimeFormat(locale, options).format(d)
}

/** @deprecated use formatMoney with the active locale and currency. */
export function formatCurrency(amount: number, locale: string = DEFAULT_LOCALE, currency: string = DEFAULT_CURRENCY): string {
  return formatMoney(amount, locale, currency)
}

export function formatDate(dateStr: string, locale: string = DEFAULT_LOCALE): string {
  return formatDateLocale(dateStr, locale, { day: 'numeric', month: 'short' })
}

// YYYY-MM-DD of a moment in the user's LOCAL time zone. toISOString() is UTC, which
// gives the previous day for the first hour or two after local midnight.
export function toLocalISO(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function todayISO(): string {
  return toLocalISO(new Date())
}

/**
 * "apríla 2026" — month and year as used after "od"/"from": the genitive month
 * name in sk/cs/pl (taken from a full date), the standalone form elsewhere.
 */
export function formatMonthYearFrom(value: string | Date, locale: string = DEFAULT_LOCALE): string {
  const d = toDate(value)
  if (Number.isNaN(d.getTime())) return ''
  if (/^(sk|cs|pl)\b/.test(locale)) {
    const parts = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(d)
    const month = parts.find(p => p.type === 'month')?.value
    const year = parts.find(p => p.type === 'year')?.value
    if (month && year) return `${month} ${year}`
  }
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(d)
}

/**
 * Display-only minus: Intl uses ASCII hyphen-minus for negatives in most
 * locales; the typographic minus (U+2212) reads better next to digits. Never
 * use this for values that are parsed again (inputs, CSV, API payloads).
 */
export function withDisplayMinus(s: string): string {
  return s.replace(/-(?=[\d\u00a0\u202f\s]*[\p{Sc}\d])/u, '\u2212')
}

/**
 * The one day-header format used by every day-grouped list: the day number
 * (shown large), the capitalized weekday, and a full localized date for
 * titles/aria-labels. E.g. sk: { dayNum: 31, weekday: 'Sobota', full: '31. októbra 2026' }.
 */
export function dayHeaderParts(value: string | Date, locale: string = DEFAULT_LOCALE): { dayNum: number; weekday: string; full: string } {
  const d = toDate(value)
  if (Number.isNaN(d.getTime())) return { dayNum: 0, weekday: '', full: typeof value === 'string' ? value : '' }
  const wd = new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(d)
  return {
    dayNum: d.getDate(),
    weekday: wd.charAt(0).toLocaleUpperCase(locale) + wd.slice(1),
    full: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(d),
  }
}

/**
 * The +/− shown in front of a money total: none for zero (no "−0,00 €" on an
 * empty month). Anything that rounds to 0,00 counts as zero.
 */
export function signFor(amount: number, sign: '+' | '−'): string {
  return Math.abs(amount) < 0.005 ? '' : sign
}
