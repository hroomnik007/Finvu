import { useMemo, useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { useAuth } from '../context/AuthContext'
import { useTranslation } from '../i18n'
import { useFormatters } from '../hooks/useFormatters'
import { useReveal } from '../hooks/useReveal'
import { fetchVariableExpenses, variableExpenseQueryKey } from '../hooks/useVariableExpenses'
import { recentMonths } from '../utils/entryDefaults'
import { comparedDay, monthPace, type PaceMonth } from '../utils/monthPace'
import { FOLD_CARD_PADDING } from '../utils/foldCard'
import type { VariableExpense } from '../types'
import { FoldHead } from './FoldHead'
import { GlassCard } from './GlassCard'
import { Skeleton } from './QueryState'

const FOLDED_KEY = 'finvu_pace_folded'
// The phone starts folded to one line (M3), the desktop panel open
const readFolded = (phone: boolean) => { try { return (localStorage.getItem(FOLDED_KEY) ?? (phone ? '1' : '0')) === '1' } catch { return phone } }

const W = 100
const H = 100

/**
 * "Tempo mesiaca" (Variabilné): is this month faster or slower than the
 * previous one / the average of the last three, up to the same day. `match`
 * follows the category pill, so the sum here equals the hero's.
 */
export function MonthPaceCard({ month, year, scope, expenses, loading, match, chartHeight = 130, phone = false }: {
  month: number
  year: number
  scope: 'personal' | 'family'
  expenses: VariableExpense[]
  loading: boolean
  match: (e: VariableExpense) => boolean
  chartHeight?: number
  /** Folded: one line, what it is compared with and the difference */
  phone?: boolean
}) {
  const { user } = useAuth()
  const { t } = useTranslation()
  const { formatAmount } = useFormatters()
  const [mode, setMode] = useState<'previous' | 'average'>('previous')
  const [folded, setFolded] = useState(() => readFolded(phone))
  // Only after a tap: a card that was left open must not move the page on its own
  const [tapped, setTapped] = useState(false)
  const reveal = useReveal<HTMLDivElement>(phone && tapped && !folded)
  const p = t.expenses.variable.pace

  const now = new Date()
  const ahead = year * 12 + month - (now.getFullYear() * 12 + now.getMonth() + 1)
  const days = new Date(year, month, 0).getDate()
  const running = ahead === 0
  const day = running ? now.getDate() : days

  // A month the user tracked only partly would make every comparison look worse
  const trackedFrom = user?.tracking_start_date?.slice(0, 10)
  const earlier = recentMonths(month, year, 4).slice(1)
  const results = useQueries({
    queries: earlier.map(([m, y]) => ({
      queryKey: variableExpenseQueryKey(m, y, scope),
      queryFn: () => fetchVariableExpenses(m, y, scope),
      enabled: !!user && ahead <= 0,
    })),
  })
  const waiting = loading || results.some(r => r.isLoading)

  const months = results.map((r, i): PaceMonth | null => {
    const [m, y] = earlier[i]
    const rows = (r.data ?? []).filter(e => !e.transfer)
    if (rows.length === 0 || (trackedFrom && trackedFrom > `${y}-${String(m).padStart(2, '0')}-01`)) return null
    return { days: new Date(y, m, 0).getDate(), rows: rows.filter(match) }
  })
  const previous = months[0]
  const all = months.filter(m => m !== null)
  const canPrevious = previous !== null
  const canAverage = all.length > 1
  const average = canAverage && (mode === 'average' || !canPrevious)
  const rows = useMemo(() => expenses.filter(match), [expenses, match])

  if (ahead > 0 || (!waiting && !canPrevious && !canAverage)) return null
  if (waiting) return <Skeleton height={folded ? (phone ? 82 : 88) : 210 + chartHeight} radius={20} />

  const pace = monthPace(rows, average ? all : [previous!], day, days)
  const prevIndex = earlier[0][0] - 1
  // The average has no month of its own, so it keeps today's number
  const shownDay = average ? day : comparedDay(day, days, previous!.days)
  const fill = (s: string) => s
    .replace('{day}', String(shownDay))
    .replace('{n}', String(all.length))
    .replace('{monthTo}', p.monthsTo[prevIndex])
    .replace('{monthIn}', t.dashboard.monthsIn[prevIndex])
  const amount = formatAmount(Math.abs(pace.diff))
  const headline = pace.diff === 0 ? p.same : (pace.diff < 0 ? p.less : p.more).replace('{amount}', amount)
  const sub = fill(running ? (average ? p.subAverage : p.subPrevious) : (average ? p.subAverageWhole : p.subPreviousWhole))
  const diffColor = pace.diff < 0 ? 'var(--aurora-emerald)' : 'var(--aurora-hi)'
  const baseName = average ? p.average : t.months[prevIndex]

  const top = Math.max(1, ...pace.now, ...pace.base) * 1.06
  const x = (i: number) => (i / (days - 1)) * W
  const y = (v: number) => H - (v / top) * H
  const line = (values: number[]) => values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)} ${y(v).toFixed(2)}`).join('')
  const at = x(day - 1)
  const dot = (v: number, size: number, style: React.CSSProperties): React.CSSProperties => ({
    position: 'absolute', left: `${at}%`, top: `${y(v)}%`, width: size, height: size, borderRadius: '50%', transform: 'translate(-50%, -50%)', ...style,
  })

  const toggleFold = () => {
    setTapped(true)
    setFolded(f => {
      try { localStorage.setItem(FOLDED_KEY, f ? '0' : '1') } catch { /* private mode */ }
      return !f
    })
  }
  const legend = (name: string, value: number, color: string) => (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, whiteSpace: 'nowrap' }}>
      <i aria-hidden style={{ width: 16, height: 4, borderRadius: 9, background: color }} />
      {name} <b className="pace-value">{formatAmount(value)}</b>
    </span>
  )

  return (
    <div ref={reveal} className="reveal">
    <GlassCard radius={20} className="pace-card" style={{ padding: FOLD_CARD_PADDING }}>
      <FoldHead title={p.title} open={!folded} onToggle={toggleFold} />
      {!folded && canPrevious && canAverage && (
        <div className="seg" role="group" aria-label={p.compareWith} style={{ margin: '2px 0 14px' }}>
          <span className="seg-thumb" aria-hidden style={{ width: 'calc((100% - 8px) / 2)', transform: `translateX(${average ? 100 : 0}%)` }} />
          <button type="button" aria-pressed={!average} onClick={() => setMode('previous')}>{fill(p.vsPrevious)}</button>
          <button type="button" aria-pressed={average} onClick={() => setMode('average')}>{p.vsAverage}</button>
        </div>
      )}
      {folded && phone ? (
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0 12px' }}>
          <span className="quiet-line">{fill(average ? p.toAverage : running ? p.toPrevious : p.toPreviousWhole)}</span>
          <b style={{ fontFamily: "'Outfit', sans-serif", fontSize: 18, fontWeight: 600, whiteSpace: 'nowrap', color: diffColor }}>{headline}</b>
        </div>
      ) : (
        <>
          <div className="pace-diff" style={{ color: diffColor }}>{headline}</div>
          <div className="quiet-line">{sub}</div>
        </>
      )}
      {!folded && (
        <>
          <div role="img" aria-label={`${headline}, ${sub}`} style={{ marginTop: 16 }}>
            <div style={{ position: 'relative', height: chartHeight }}>
              <svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden className="pace-lines">
                <path d={`M0 ${H}H${W}M0 ${H / 2}H${W}`} stroke="var(--aurora-gline)" />
                <path d={line(pace.base)} stroke="var(--aurora-lo)" strokeWidth={2.5} strokeDasharray="1 6" strokeLinecap="round" />
                <path d={`${line(pace.now)}L${at.toFixed(2)} ${H}L0 ${H}Z`} style={{ fill: 'var(--aurora-out)' }} opacity={0.14} />
                <path d={line(pace.now)} stroke="var(--aurora-out)" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />
                {running && <path d={`M${at.toFixed(2)} 0V${H}`} stroke="var(--aurora-hi)" strokeWidth={1.5} opacity={0.35} />}
              </svg>
              <span style={dot(pace.baseSpent, 11, { background: 'var(--aurora-card)', border: '2.5px solid var(--aurora-lo)' })} />
              <span style={dot(pace.spent, 15, { background: 'var(--aurora-out)', border: '3px solid var(--aurora-card)' })} />
            </div>
            <div className="pace-axis" aria-hidden>
              {(!running || at > 14) && <span style={{ left: 0 }}>1.</span>}
              {running && <span style={{ left: `${at}%`, transform: `translateX(-${at}%)`, color: 'var(--aurora-hi)' }}>{t.dashboard.heatmapToday}</span>}
              {(!running || at < 84) && <span style={{ right: 0 }}>{days}.</span>}
            </div>
          </div>
          <div className="pace-legend">
            {legend(t.months[month - 1], pace.spent, 'var(--aurora-out)')}
            {legend(baseName, pace.baseSpent, 'var(--aurora-lo)')}
          </div>
        </>
      )}
    </GlassCard>
    </div>
  )
}
