import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { HeroCard, HeroFigure } from './HeroCard'
import { HeroAmountPlaceholder, QueryError } from './QueryState'
import { getMonthlySeries } from '../api/transactions'
import { useAuth } from '../context/AuthContext'
import { useCountUp } from '../hooks/useCountUp'
import { useFormatters } from '../hooks/useFormatters'
import { useTranslation } from '../i18n'
import { trackingStartOf } from '../utils/trackingStart'
import { axisTop, chartMonths, monthKey } from '../utils/balanceChart'

type Mode = 'all' | 'expense' | 'income'
const MODES: Mode[] = ['all', 'expense', 'income']
const CHART_HEIGHT = 120

/**
 * Prehľad's balance card (NV 2026-12-30): a switch between the account balance,
 * the month's expenses and its income, six months as bars that open the month,
 * and the month's three figures.
 */
export function BalanceCard({ month, year, scope, balance, income, expenses, loading, failed, onRetry, onMonthChange }: {
  month: number
  year: number
  scope: 'personal' | 'family'
  balance: number
  income: number
  expenses: number
  loading: boolean
  failed: boolean
  onRetry: () => Promise<unknown>
  onMonthChange: (month: number, year: number) => void
}) {
  const { t, locale } = useTranslation()
  const { user } = useAuth()
  const { formatAmount, formatAmountParts, formatPercent } = useFormatters()
  const [mode, setMode] = useState<Mode>('all')

  const viewed = monthKey(year, month)
  const now = new Date()
  const keys = chartMonths(viewed, monthKey(now.getFullYear(), now.getMonth() + 1))
  const from = keys[0]
  const to = keys[keys.length - 1]
  const { data } = useQuery({
    queryKey: ['monthlySeries', from, to, scope, null],
    queryFn: () => getMonthlySeries(from, to, scope),
    enabled: !!user,
  })
  const start = (trackingStartOf(user) ?? '').slice(0, 7)
  const bars = keys.map(key => {
    const row = data?.months.find(m => m.month === key)
    // The viewed month shows the same figures as the rest of the card
    const own = key === viewed && !loading && !failed
    return { key, income: own ? income : row?.income ?? 0, expense: own ? expenses : row?.expense ?? 0, off: key < start }
  })
  const top = axisTop(Math.max(0, ...bars.flatMap(b => [b.income, b.expense])))
  const barHeight = (n: number) => (n > 0 ? `max(3px, ${(n / top) * 100}%)` : 0)
  const axisLabel = (n: number) => new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(n)

  const figure = mode === 'all' ? balance : mode === 'expense' ? expenses : income
  const animated = useCountUp(figure, 500)
  // The last frame can land a hair off the target: show the exact figure then
  const shown = Math.abs(animated - figure) < 0.005 ? figure : animated
  const parts = formatAmountParts(Math.abs(shown))
  // A balance is a state, not a change: only a negative one gets a sign
  const main = `${figure < 0 && shown < 0 ? '−' : ''}${parts.main}`

  const change = income - expenses
  const inMonth = (m: number) => t.dashboard.monthsIn[m]
  const title = mode === 'all' ? t.dashboard.totalBalance
    : (mode === 'expense' ? t.dashboard.heroSpentIn : t.dashboard.heroReceivedIn).replace('{month}', inMonth(month - 1))
  const prevKey = monthKey(month === 1 ? year - 1 : year, month === 1 ? 12 : month - 1)
  const prevRow = data?.months.find(m => m.month === prevKey)
  let sub: ReactNode = null
  if (mode === 'all') {
    sub = <>{t.dashboard.heroMonthChange.replace('{month}', inMonth(month - 1))} <b>{change >= 0 ? '+' : '−'}{formatAmount(Math.abs(change))}</b></>
  } else if (prevRow && prevKey >= start) {
    const prev = mode === 'expense' ? prevRow.expense : prevRow.income
    const diff = Math.round((figure - prev) * 100) / 100
    const prevIn = inMonth((month + 10) % 12)
    // A running month against a whole one says little: only name last month's total
    sub = viewed >= monthKey(now.getFullYear(), now.getMonth() + 1)
      ? <>{t.dashboard.heroPrevTotal.replace('{month}', prevIn)} <b>{formatAmount(prev)}</b></>
      : diff === 0 ? t.dashboard.heroSameAs.replace('{month}', prevIn)
      : (diff > 0 ? t.dashboard.heroMoreThan : t.dashboard.heroLessThan).replace('{amount}', formatAmount(Math.abs(diff))).replace('{month}', prevIn)
  }

  const modeLabel: Record<Mode, string> = { all: t.dashboard.heroAll, expense: t.dashboard.expenses, income: t.dashboard.income }
  const cell = (label: string, value: string, color?: string) => (
    <div style={{ minWidth: 0 }}>
      <span className="hs-l">{color && <i style={{ background: color, borderRadius: 3 }} />}{label}</span>
      <span className="hs-v">{value}</span>
    </div>
  )

  return (
    <HeroCard>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="seg" role="group" aria-label={t.dashboard.heroShow}>
          <span className="seg-thumb" aria-hidden style={{ width: `calc((100% - 8px) / ${MODES.length})`, transform: `translateX(${MODES.indexOf(mode) * 100}%)` }} />
          {MODES.map(m => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>{modeLabel[m]}</button>
          ))}
        </div>

        {failed ? <QueryError compact onRetry={onRetry} /> : loading ? <HeroAmountPlaceholder error={false} /> : (
          <div>
            <div className="hero-sub" style={{ margin: 0, fontWeight: 600 }}>{title}</div>
            <HeroFigure main={main} rest={parts.rest} />
            <div className="hero-sub" style={{ minHeight: 20 }}>{sub}</div>
          </div>
        )}

        <div className="month-bars" role="group" aria-label={t.dashboard.heroChart} style={{ ['--bars-h' as string]: `${CHART_HEIGHT}px` }}>
          <div className="month-bars-axis" aria-hidden>
            {[top, top / 2, 0].map((v, i) => <span key={i} style={{ top: `${i * 50}%` }}>{axisLabel(v)}</span>)}
          </div>
          {bars.map(b => {
            const [y, m] = b.key.split('-').map(Number)
            const on = b.key === viewed
            const label = `${t.months[m - 1]} ${y}: ${t.dashboard.income} ${formatAmount(b.income)}, ${t.dashboard.expenses} ${formatAmount(b.expense)}`
            return (
              <button key={b.key} type="button" aria-pressed={on} aria-label={label} title={label} disabled={b.off} onClick={() => { if (!on) onMonthChange(m, y) }}>
                <span className="month-bars-pair">
                  <i style={{ height: barHeight(b.income), background: 'var(--aurora-in)', opacity: mode === 'expense' ? 0.18 : 1 }} />
                  <i style={{ height: barHeight(b.expense), background: 'var(--aurora-out)', opacity: mode === 'income' ? 0.18 : 1 }} />
                </span>
                <span className="month-bars-label">{t.monthsShort[m - 1]}</span>
              </button>
            )
          })}
        </div>

        {!loading && !failed && (
          <div className="balance-cells">
            {cell(t.dashboard.income, formatAmount(income), 'var(--aurora-in)')}
            {cell(t.dashboard.expenses, formatAmount(expenses), 'var(--aurora-out)')}
            {cell(t.dashboard.savingsRate, income > 0 ? formatPercent(Math.round((change / income) * 100)) : '—')}
          </div>
        )}
      </div>
    </HeroCard>
  )
}
