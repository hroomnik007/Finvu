import { useState } from 'react'
import { Zap } from 'lucide-react'
import { parseQuickEntry } from '../utils/quickEntry'
import { decimalSeparator, formatAmountInput } from '../utils/amountInput'
import { useTranslation } from '../i18n'

/**
 * One line at the top of the expense form ("kaufland 42,30 včera") that fills
 * amount, description and date as it is typed; the category then follows from
 * the description (useCategorySuggestion). The full form stays below.
 */
export function QuickEntryField({ onAmount, onDescription, onDate }: {
  onAmount: (value: string) => void
  onDescription: (value: string) => void
  onDate: (iso: string) => void
}) {
  const { t, locale } = useTranslation()
  const [text, setText] = useState('')
  const change = (value: string) => {
    setText(value)
    if (!value.trim()) return
    const parsed = parseQuickEntry(value, new Date())
    if (parsed.amount !== null) onAmount(formatAmountInput(parsed.amount, decimalSeparator(locale)))
    if (parsed.description) onDescription(parsed.description)
    if (parsed.date) onDate(parsed.date)
  }
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 12, border: '1px dashed var(--aurora-gline)', background: 'var(--aurora-glass)' }}>
      <Zap size={14} color="var(--aurora-faint)" aria-hidden="true" style={{ flexShrink: 0 }} />
      <input
        type="text"
        value={text}
        onChange={e => change(e.target.value)}
        placeholder={t.fab.quickEntryPlaceholder}
        aria-label={t.fab.quickEntryLabel}
        autoComplete="off"
        enterKeyHint="next"
        style={{ flex: 1, minWidth: 0, background: 'transparent', border: 'none', outline: 'none', color: 'var(--aurora-hi)', fontFamily: "'Manrope', sans-serif", fontSize: 13 }}
      />
    </label>
  )
}
