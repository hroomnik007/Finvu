import { useCallback, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { GlassCard } from './GlassCard'
import { useTranslation } from '../i18n'
import { useDismiss } from '../hooks/useDismiss'
import { useReveal } from '../hooks/useReveal'

export interface ForecastRow {
  label: string
  /** Second line under the label ("prišlo 8 870,89 € · príde ešte 944,30 €"). */
  sub?: string
  amount: string
  /** income: green amount; estimate: muted amount; subtotal: tinted row. */
  tone?: 'income' | 'estimate' | 'subtotal'
}

interface ForecastCardProps {
  title: string
  /** Right of the title, e.g. "ostáva 22 dní" (running month only). */
  note?: string
  /** The calculation, top to bottom: income, fixed, what is left, variable. */
  rows: ForecastRow[]
  resultLabel: string
  resultText: string
  resultColor: string
  /** Under the result: the expected account balance on the last day. */
  end?: { label: string; text: string }
  /** Desktop: the calculation opens over the cards below, nothing moves. */
  floating?: boolean
}

/**
 * Month end: the calculation behind the expected result, line by line
 * (income − fixed = left for everyday spending − variable so far − variable
 * still expected = result of the month). Every line follows the data.
 */
export function ForecastCard({ title, note, rows, resultLabel, resultText, resultColor, end, floating }: ForecastCardProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  // The phone shows the whole card, the desktop the calculation that floats under it
  const reveal = useReveal<HTMLDivElement>(open)
  useDismiss(floating && open ? '.fc-card' : null, close)
  return (
    <div ref={floating ? undefined : reveal} className={floating ? undefined : 'reveal'} style={floating ? { display: 'contents' } : undefined}>
    <GlassCard radius={20} className="fc-card" style={floating ? { position: 'relative', zIndex: open ? 20 : undefined } : undefined}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
        <h3 className="card-title">{title}</h3>
        {note && <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', whiteSpace: 'nowrap' }}>{note}</span>}
      </div>
      <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-lo)', margin: 0 }}>{end?.label ?? resultLabel}</p>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: '2px 10px' }}>
        <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 28, fontWeight: 600, letterSpacing: '-0.3px', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', color: end ? 'var(--aurora-hi)' : resultColor }}>{end?.text ?? resultText}</span>
        {end && <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', color: resultColor }}>{t.dashboard.fcMonthChange.replace('{amount}', resultText)}</span>}
      </div>
      <button type="button" className="fold-btn" aria-expanded={open} onClick={() => setOpen(o => !o)} style={{ marginBottom: open && !floating ? 0 : -10 }}>
        <span style={{ fontSize: 13, color: 'var(--aurora-lo)' }}>{t.dashboard.fcHow}</span>
        <ChevronDown size={16} aria-hidden style={{ transform: open ? 'rotate(180deg)' : 'none' }} />
      </button>
      {open && <div ref={floating ? reveal : undefined} className={floating ? 'fc-float reveal' : undefined}>
      {rows.map(r => (
        <div
          key={r.label}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
            padding: r.tone === 'subtotal' ? '9px 16px' : '8px 0',
            margin: r.tone === 'subtotal' ? '0 -16px' : 0,
            background: r.tone === 'subtotal' ? 'var(--aurora-hover)' : 'transparent',
            borderTop: r.tone === 'subtotal' ? 'none' : '1px solid var(--aurora-gline)',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, color: 'var(--aurora-hi)', margin: 0 }}>{r.label}</p>
            {r.sub && <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', margin: '2px 0 0' }}>{r.sub}</p>}
          </div>
          <span style={{
            fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0, fontVariantNumeric: 'tabular-nums',
            color: r.tone === 'income' ? 'var(--aurora-emerald)' : r.tone === 'estimate' ? 'var(--aurora-lo)' : 'var(--aurora-hi)',
          }}>{r.amount}</span>
        </div>
      ))}
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginTop: 4, paddingTop: 10, borderTop: '1px solid var(--aurora-gline)' }}>
        <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 700, color: 'var(--aurora-hi)' }}>{resultLabel}</span>
        <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 24, fontWeight: 700, color: resultColor, letterSpacing: '-0.3px', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{resultText}</span>
      </div>
      </div>}
    </GlassCard>
    </div>
  )
}
