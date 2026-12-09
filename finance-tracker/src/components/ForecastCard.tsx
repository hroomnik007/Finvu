import { GlassCard } from './GlassCard'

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
}

/**
 * Month end: the calculation behind the expected result, line by line
 * (income − fixed = left for everyday spending − variable so far − variable
 * still expected = result of the month). Every line follows the data.
 */
export function ForecastCard({ title, note, rows, resultLabel, resultText, resultColor, end }: ForecastCardProps) {
  return (
    <GlassCard radius={16}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
        <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', margin: 0 }}>{title}</p>
        {note && <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', whiteSpace: 'nowrap' }}>{note}</span>}
      </div>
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
            {r.sub && <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 11.5, color: 'var(--aurora-faint)', margin: '2px 0 0' }}>{r.sub}</p>}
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
      {end && (
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 6, fontFamily: "'Manrope', sans-serif", fontSize: 12 }}>
          <span style={{ color: 'var(--aurora-faint)' }}>{end.label}</span>
          <span style={{ color: 'var(--aurora-hi)', fontWeight: 700, whiteSpace: 'nowrap' }}>{end.text}</span>
        </div>
      )}
    </GlassCard>
  )
}
