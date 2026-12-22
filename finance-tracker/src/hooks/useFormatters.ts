import { useSettingsContext } from '../context/SettingsContext'
import { useTranslation } from '../i18n'
import { formatMoney, formatMoneyWhole, formatMoneyParts, formatNumber, formatPercent, formatDateLocale, withDisplayMinus } from '../utils/format'

// One place for UI formatting: amounts use the active language's number
// conventions (Intl) and the user's currency; dates use the active language.
export function useFormatters() {
  const { settings } = useSettingsContext()
  const { locale } = useTranslation()
  const currency = settings.currency || 'EUR'

  // Display only: negatives use the typographic minus (U+2212).
  const formatAmount = (amount: number): string => withDisplayMinus(formatMoney(amount, locale, currency))

  const formatAmountWhole = (amount: number): string => withDisplayMinus(formatMoneyWhole(amount, locale, currency))

  const formatAmountParts = (amount: number) => {
    const p = formatMoneyParts(amount, locale, currency)
    return { ...p, main: withDisplayMinus(p.main) }
  }

  // "579,26 / 300 €": two amounts with the currency once, whole limits without cents
  const formatPair = (amount: number, limit: number): string => {
    const bare = (n: number, digits: number) => withDisplayMinus(formatNumber(n, locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }))
    const whole = Number.isInteger(limit)
    const limitText = whole ? formatAmountWhole(limit) : formatAmount(limit)
    return /\d$/.test(limitText) ? `${formatAmount(amount)} / ${bare(limit, whole ? 0 : 2)}` : `${bare(amount, 2)} / ${limitText}`
  }

  const formatNum = (value: number, options?: Intl.NumberFormatOptions): string => formatNumber(value, locale, options)
  const formatPct = (value: number): string => formatPercent(value, locale)

  // Numeric date following the user's explicit date-format preference (Settings).
  const formatDate = (dateStr: string): string => {
    if (!dateStr) return ''
    try {
      const d = new Date(dateStr + 'T00:00:00')
      if (Number.isNaN(d.getTime())) return dateStr
      const day   = String(d.getDate()).padStart(2, '0')
      const month = String(d.getMonth() + 1).padStart(2, '0')
      const year  = d.getFullYear()
      switch (settings.dateFormat) {
        case 'YYYY-MM-DD': return `${year}-${month}-${day}`
        case 'MM/DD/YYYY': return `${month}/${day}/${year}`
        default:           return `${day}.${month}.${year}`
      }
    } catch {
      return dateStr
    }
  }

  // Date with month names etc. in the active language.
  const formatLongDate = (value: string | Date, options?: Intl.DateTimeFormatOptions): string =>
    formatDateLocale(value, locale, options)

  return { formatAmount, formatAmountWhole, formatAmountParts, formatPair, formatNumber: formatNum, formatPercent: formatPct, formatDate, formatLongDate, locale, currency }
}
