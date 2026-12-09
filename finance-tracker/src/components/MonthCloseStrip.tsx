import { useState } from 'react'
import { CalendarCheck, X } from 'lucide-react'
import { closedMonth, inCloseWeek, markMonthCloseSeen, monthCloseSeen, useMonthClose } from '../hooks/useMonthClose'
import { useFormatters } from '../hooks/useFormatters'
import { useTranslation } from '../i18n'
import { pluralText } from '../utils/plural'

/**
 * U11: on Prehľad during days 1–7, a narrow strip under the hero that leads to
 * the month close: "Uzavri november · +29,10 € · 1 kategória nad limitom".
 * Opening it or the ✕ hides it until the next month.
 */
export function MonthCloseStrip({ onOpen }: { onOpen: () => void }) {
  const [{ month, year }] = useState(() => closedMonth())
  const [hidden, setHidden] = useState(() => !inCloseWeek() || monthCloseSeen(month, year))
  if (hidden) return null
  const hide = () => { markMonthCloseSeen(month, year); setHidden(true) }
  return <StripBody month={month} year={year} onOpen={() => { hide(); onOpen() }} onHide={hide} />
}

// Its own component so the month's data loads only while the strip is shown
function StripBody({ month, year, onOpen, onHide }: { month: number; year: number; onOpen: () => void; onHide: () => void }) {
  const { t, locale } = useTranslation()
  const { formatAmount } = useFormatters()
  const { isLoading, result, over } = useMonthClose(month, year)
  const monthName = new Intl.DateTimeFormat(locale, { month: 'long' }).format(new Date(year, month - 1, 1))
  const facts = isLoading ? '' : [
    `${result >= 0 ? '+' : '−'}${formatAmount(Math.abs(result))}`,
    over.length > 0 ? pluralText(over.length, t.notifications.mcStripOver, locale) : '',
  ].filter(Boolean).join(' · ')
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 8px 10px 14px', borderRadius: 16, background: 'var(--aurora-glass)', border: '1px solid var(--aurora-gline)' }}>
      <CalendarCheck size={18} color="var(--aurora-violet-text)" strokeWidth={1.9} aria-hidden style={{ flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13.5, fontWeight: 700, color: 'var(--aurora-hi)' }}>{t.notifications.mcStripTitle.replace('{month}', monthName)}</div>
        {facts && <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{facts}</div>}
      </div>
      <button type="button" onClick={onOpen}
        style={{ flexShrink: 0, height: 32, padding: '0 14px', borderRadius: 99, border: 'none', cursor: 'pointer', fontFamily: "'Manrope', sans-serif", fontSize: 12.5, fontWeight: 700, color: '#fff', background: 'linear-gradient(135deg,var(--aurora-violet),var(--aurora-fuchsia))' }}>
        {t.notifications.mcOpen}
      </button>
      <button type="button" className="hit-44" onClick={onHide} aria-label={t.notifications.mcDismiss} title={t.notifications.mcDismiss}
        style={{ flexShrink: 0, width: 30, height: 30, display: 'grid', placeItems: 'center', borderRadius: 9, border: 'none', background: 'transparent', color: 'var(--aurora-faint)', cursor: 'pointer' }}>
        <X size={15} />
      </button>
    </div>
  )
}
