import { useMemo } from 'react'
import { GlassCard } from './GlassCard'
import { FoldHead } from './FoldHead'
import { FOLD_CARD_PADDING } from '../utils/foldCard'
import type { DonutDatum } from './CategoryDonutCard'
import { distinctColors } from '../utils/distinctColors'
import { wholePercents } from '../utils/wholePercents'
import { useFormatters } from '../hooks/useFormatters'

const TOP = 3

/** Phone Prehľad: one bar with a slice per category and the biggest three; the
 *  full donut unfolds from the title row. Same colours and percentages as the donut. */
export function CategorySummaryCard({ data, title, onOpen }: { data: DonutDatum[]; title: string; onOpen: () => void }) {
  const { formatAmount, formatPercent } = useFormatters()
  const rows = useMemo(() => {
    const sorted = data.filter(d => d.value > 0).sort((a, b) => b.value - a.value)
    const colors = distinctColors(sorted.map(d => d.color))
    const pct = wholePercents(sorted.map(d => d.value))
    return sorted.map((d, i) => ({ ...d, color: colors[i], pct: pct[i] }))
  }, [data])
  return (
    <GlassCard radius={20} style={{ padding: FOLD_CARD_PADDING }}>
      <FoldHead title={title} open={false} onToggle={onOpen} />
      <div aria-hidden style={{ display: 'flex', gap: 2, height: 10, borderRadius: 99, overflow: 'hidden', margin: '4px 0 8px' }}>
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
