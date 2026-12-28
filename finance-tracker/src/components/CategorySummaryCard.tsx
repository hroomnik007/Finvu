import { useMemo } from 'react'
import { GlassCard } from './GlassCard'
import type { DonutDatum } from './CategoryDonutCard'
import { distinctColors } from '../utils/distinctColors'
import { wholePercents } from '../utils/wholePercents'
import { useFormatters } from '../hooks/useFormatters'
import { useTranslation } from '../i18n'

const TOP = 3

/** Phone Prehľad: one bar with a slice per category and the biggest three; the
 *  full donut is one tap away. Same colours and percentages as the donut. */
export function CategorySummaryCard({ data, title, onShowAll }: { data: DonutDatum[]; title: string; onShowAll: () => void }) {
  const { formatAmount, formatPercent } = useFormatters()
  const { t } = useTranslation()
  const rows = useMemo(() => {
    const sorted = data.filter(d => d.value > 0).sort((a, b) => b.value - a.value)
    const colors = distinctColors(sorted.map(d => d.color))
    const pct = wholePercents(sorted.map(d => d.value))
    return sorted.map((d, i) => ({ ...d, color: colors[i], pct: pct[i] }))
  }, [data])
  return (
    <GlassCard radius={20}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
        <h3 style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', margin: 0 }}>{title}</h3>
        <button type="button" className="card-link hit-44" onClick={onShowAll}>{t.dashboard.allCategories}</button>
      </div>
      <div aria-hidden style={{ display: 'flex', gap: 2, height: 10, borderRadius: 99, overflow: 'hidden', marginBottom: 8 }}>
        {rows.map(r => <span key={r.name} style={{ flex: `${r.value} 1 0`, minWidth: 2, background: r.color }} />)}
      </div>
      {rows.slice(0, TOP).map(r => (
        <div key={r.name} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', fontFamily: "'Manrope', sans-serif", fontSize: 13 }}>
          <span aria-hidden style={{ width: 9, height: 9, borderRadius: '50%', background: r.color, flexShrink: 0 }} />
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--aurora-hi)' }}>
            {r.name} <span style={{ color: 'var(--aurora-lo)' }}>· {formatPercent(r.pct)}</span>
          </span>
          <span style={{ fontFamily: "'Outfit', sans-serif", fontWeight: 700, color: 'var(--aurora-hi)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{formatAmount(r.value)}</span>
        </div>
      ))}
    </GlassCard>
  )
}
