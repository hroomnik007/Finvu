import { Tag } from 'lucide-react'
import type { SeriesMonth } from '../api/transactions'
import type { Category } from '../types'
import { GlassCard } from './GlassCard'
import { useFormatters } from '../hooks/useFormatters'
import { useTranslation } from '../i18n'
import { CATEGORY_ICON_MAP } from '../utils/categoryIcons'
import { formatPercent } from '../utils/format'

const cardTitle: React.CSSProperties = { fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', margin: '0 0 10px' }

/**
 * Príjmy, desktop right panel (like Variabilné / Fixné): this month's income by
 * category, and the year month by month. Both come from the monthly series the
 * page already loads for its "Rok" tile, so the figures match the Annual page.
 */
export function IncomeSidePanel({ months, month, year, categories }: {
  months: SeriesMonth[]
  month: number
  year: number
  categories: Category[]
}) {
  const { formatAmount, formatAmountWhole } = useFormatters()
  const { t, locale } = useTranslation()
  const key = `${year}-${String(month).padStart(2, '0')}`
  const current = months.find(m => m.month === key)
  const sources = (current?.categories ?? []).filter(c => c.type === 'income' && c.total > 0)
  const total = sources.reduce((s, c) => s + c.total, 0)
  const byMonth = new Map(months.map(m => [m.month, m.income]))
  const maxMonth = Math.max(1, ...months.map(m => m.income))
  const iconFor = (name: string) => {
    const cat = categories.find(c => c.type === 'income' && c.name.trim().toLowerCase() === name.trim().toLowerCase())
    return { Icon: CATEGORY_ICON_MAP[cat?.icon ?? ''] ?? Tag, color: cat?.color ?? 'var(--aurora-emerald)' }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <GlassCard radius={20}>
        <h3 style={cardTitle}>{t.income.sourcesTitle}</h3>
        {sources.length === 0 ? (
          <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', margin: 0 }}>{t.income.noSources}</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {sources.map(s => {
              const { Icon, color } = iconFor(s.name)
              const share = total > 0 ? (s.total / total) * 100 : 0
              return (
                <div key={s.name || '-'} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 30, height: 30, borderRadius: 10, background: `color-mix(in srgb, ${color} 16%, transparent)`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Icon size={15} color={color} strokeWidth={1.8} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                      <span style={{ flex: 1, minWidth: 0, fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name || t.annual.noCategory}</span>
                      <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 13, fontWeight: 700, color: 'var(--aurora-hi)', whiteSpace: 'nowrap' }}>{formatAmount(s.total)}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 5 }}>
                      <div style={{ flex: 1, height: 4, borderRadius: 3, background: 'var(--aurora-gline)', overflow: 'hidden' }}>
                        <div style={{ width: `${share}%`, height: '100%', borderRadius: 3, background: 'var(--aurora-emerald)' }} />
                      </div>
                      <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 11.5, color: 'var(--aurora-faint)', minWidth: 32, textAlign: 'right' }}>{formatPercent(Math.round(share), locale)}</span>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </GlassCard>

      <GlassCard radius={20}>
        <h3 style={cardTitle}>{t.income.yearlyIncomeTitle.replace('{year}', String(year))}</h3>
        {/* 12 columns, the viewed month in full colour; months without data are a dashed line */}
        <div role="img" aria-label={t.income.yearChartAria.replace('{year}', String(year))} style={{ display: 'grid', gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', gap: 4, alignItems: 'end', height: 72 }}>
          {Array.from({ length: 12 }, (_, i) => {
            const k = `${year}-${String(i + 1).padStart(2, '0')}`
            const v = byMonth.get(k)
            const on = i + 1 === month
            return (
              <div key={k} title={v ? `${t.monthsShort[i]}: ${formatAmountWhole(v)}` : t.monthsShort[i]} style={{ height: '100%', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
                {v && v > 0
                  ? <div style={{ width: '70%', height: `${Math.max(4, (v / maxMonth) * 100)}%`, borderRadius: '3px 3px 0 0', background: on ? 'var(--aurora-emerald)' : 'color-mix(in srgb, var(--aurora-emerald) 35%, transparent)' }} />
                  : <div style={{ width: '70%', borderBottom: '2px dashed var(--aurora-gline)' }} />}
              </div>
            )
          })}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', gap: 4, marginTop: 4 }}>
          {t.monthsShort.map((m, i) => (
            <span key={m} style={{ fontFamily: "'Manrope', sans-serif", fontSize: 10, textAlign: 'center', color: i + 1 === month ? 'var(--aurora-hi)' : 'var(--aurora-faint)', fontWeight: i + 1 === month ? 700 : 500 }}>{m.charAt(0)}</span>
          ))}
        </div>
      </GlassCard>
    </div>
  )
}
