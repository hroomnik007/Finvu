import { useState } from 'react'
import type { SeriesMonth } from '../api/transactions'
import { GlassCard } from './GlassCard'
import { useFormatters } from '../hooks/useFormatters'
import { useTranslation } from '../i18n'

/**
 * Príjmy: the year month by month, under the list (phone and desktop). Short
 * month names under the columns, bars at most 34 px wide so the full-width
 * card on desktop is not a row of slabs. A column switches Príjmy to its month; the viewed month
 * is in full colour with an outline, hover shows "December · 1 523,19 €".
 * Months before tracking started and future months cannot be chosen.
 */
export function IncomeYearCard({ months, month, year, yearTotal, trackingStart, onMonthChange }: {
  months: SeriesMonth[]
  month: number
  year: number
  /** The year's income so far (same figure as the hero's "Rok" tile). */
  yearTotal: number
  /** YYYY-MM-DD, or null when unknown. */
  trackingStart: string | null
  onMonthChange: (month: number, year: number) => void
}) {
  const { formatAmount } = useFormatters()
  const { t } = useTranslation()
  const [hover, setHover] = useState<number | null>(null)
  const byMonth = new Map(months.map(m => [m.month, m.income]))
  const maxMonth = Math.max(1, ...months.map(m => m.income))
  const now = new Date()
  const nowKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const startKey = trackingStart?.slice(0, 7) ?? null
  const shown = hover ?? month
  const shownKey = `${year}-${String(shown).padStart(2, '0')}`

  return (
    <GlassCard radius={20}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
        <h3 style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', margin: 0 }}>{t.income.yearlyIncomeTitle.replace('{year}', String(year))}</h3>
        <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', whiteSpace: 'nowrap' }}>{formatAmount(yearTotal)}</span>
      </div>
      {/* The label of the hovered (or viewed) month */}
      <p aria-live="polite" style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 600, color: hover ? 'var(--aurora-hi)' : 'var(--aurora-lo)', margin: '0 0 8px', textAlign: 'right' }}>
        {t.months[shown - 1]} · {formatAmount(byMonth.get(shownKey) ?? 0)}
      </p>
      <div role="group" aria-label={t.income.yearChartAria.replace('{year}', String(year))} style={{ display: 'grid', gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', gap: 4, alignItems: 'end', height: 72 }}>
        {Array.from({ length: 12 }, (_, i) => {
          const k = `${year}-${String(i + 1).padStart(2, '0')}`
          const v = byMonth.get(k) ?? 0
          const on = i + 1 === month
          const disabled = k > nowKey || (startKey !== null && k < startKey)
          const hot = hover === i + 1
          return (
            <button
              key={k}
              type="button"
              disabled={disabled}
              aria-pressed={on}
              aria-label={`${t.months[i]} · ${formatAmount(v)}`}
              onClick={() => onMonthChange(i + 1, year)}
              onMouseEnter={() => !disabled && setHover(i + 1)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => !disabled && setHover(i + 1)}
              onBlur={() => setHover(null)}
              style={{ height: '100%', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: 0, background: 'transparent', border: 'none', cursor: disabled ? 'default' : 'pointer' }}
            >
              {v > 0
                ? <span style={{
                    display: 'block', width: '72%', maxWidth: 34, height: `${Math.max(4, (v / maxMonth) * 100)}%`, borderRadius: 3,
                    background: on || hot ? 'var(--aurora-emerald)' : 'color-mix(in srgb, var(--aurora-emerald) 35%, transparent)',
                    outline: on ? '2px solid var(--aurora-hi)' : 'none', outlineOffset: 1,
                    transition: 'background .12s ease',
                  }} />
                : <span style={{ display: 'block', width: '72%', maxWidth: 34, borderBottom: `2px ${disabled ? 'dashed' : 'solid'} var(--aurora-gline)`, outline: on ? '2px solid var(--aurora-hi)' : 'none', outlineOffset: 1 }} />}
            </button>
          )
        })}
      </div>
      <div aria-hidden style={{ display: 'grid', gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', gap: 4, marginTop: 6 }}>
        {t.monthsShort.map((m, i) => (
          <span key={m} style={{ fontFamily: "'Manrope', sans-serif", fontSize: 11, textAlign: 'center', whiteSpace: 'nowrap', color: i + 1 === month ? 'var(--aurora-hi)' : 'var(--aurora-faint)', fontWeight: i + 1 === month ? 700 : 500 }}>{m}</span>
        ))}
      </div>
    </GlassCard>
  )
}
