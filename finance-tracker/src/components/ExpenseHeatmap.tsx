import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Tag } from 'lucide-react'
import type { VariableExpense, Category } from '../types'
import { useFormatters } from '../hooks/useFormatters'
import { useTranslation } from '../i18n'
import { pluralText } from '../utils/plural'
import { GlassCard } from './GlassCard'
import { FoldHead } from './FoldHead'
import { FOLD_CARD_PADDING } from '../utils/foldCard'
import { ownCategory } from '../utils/ownCategory'
import { CATEGORY_ICON_MAP } from '../utils/categoryIcons'
import { todayISO } from '../utils/format'
import { useSettingsContext } from '../context/SettingsContext'
import { heatBg, heatInk, heatLevelIn, heatThresholds } from '../utils/heatLevel'
import { useAuth } from '../context/AuthContext'

interface ExpenseHeatmapProps {
  expenses: VariableExpense[]
  month: number
  year: number
  categories?: Category[]
  onNavigate?: (page: 'variable-expenses') => void
  /** Phone Prehľad: the title row folds the card. */
  onFold?: () => void
}


type TooltipState = {
  date: string
  amount: number
  x: number
  y: number
  dayExpenses: VariableExpense[]
} | null

export function ExpenseHeatmap({ expenses, month, year, categories = [], onNavigate, onFold }: ExpenseHeatmapProps) {
  const { formatAmount, formatAmountWhole, formatLongDate } = useFormatters()
  const { t, locale } = useTranslation()
  const { settings } = useSettingsContext()
  const { user } = useAuth()
  const [tooltip, setTooltip] = useState<TooltipState>(null)
  const [lastClickedDay, setLastClickedDay] = useState<string | null>(null)

  // The day-detail popup is anchored to a fixed viewport position captured at
  // open time, so once the page scrolls it would float detached over unrelated
  // content ("prilepený"). Dismiss it on any scroll / resize / outside tap.
  useEffect(() => {
    if (!tooltip) return
    const close = () => setTooltip(null)
    window.addEventListener('scroll', close, { passive: true, capture: true })
    window.addEventListener('resize', close)
    window.addEventListener('pointerdown', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
      window.removeEventListener('pointerdown', close)
    }
  }, [tooltip])

  const daysInMonth = new Date(year, month, 0).getDate()

  const dailyTotals: Record<string, number> = {}
  const dailyExpenses: Record<string, VariableExpense[]> = {}
  for (const exp of expenses) {
    dailyTotals[exp.date] = (dailyTotals[exp.date] || 0) + exp.amount
    if (!dailyExpenses[exp.date]) dailyExpenses[exp.date] = []
    dailyExpenses[exp.date].push(exp)
  }

  // Steps from this month's own day totals (utils/heatLevel), so the colours
  // tell an ordinary day from an expensive one whatever the household spends
  const th = heatThresholds(Object.values(dailyTotals))
  const severityColor = (amount: number): string => heatBg(heatLevelIn(amount, th))

  const todayStr = todayISO()
  // A past day with no variable expense counts as a "no-spend day" only since
  // tracking started (before that the app simply has no data)
  const trackingStart = (user?.tracking_start_date ?? user?.createdAt ?? '').slice(0, 10)
  const isCurrentMonth = todayStr.startsWith(`${year}-${String(month).padStart(2, '0')}`)
  const todayDay = isCurrentMonth ? new Date().getDate() : 0

  const monthLabel = `${t.dashboard.monthsLower[month - 1]} ${year} · ${t.dashboard.heatmapNote}`
  // A real calendar: 7 columns starting on the user's first day of the week
  // (t.daysShort starts on Monday), so weekday patterns are readable.
  const sundayFirst = settings.firstDayOfWeek === 'sunday'
  const weekdayLabels = sundayFirst ? [t.daysShort[6], ...t.daysShort.slice(0, 6)] : t.daysShort
  const firstWeekday = new Date(year, month - 1, 1).getDay() // 0 = Sunday
  const leadingBlanks = sundayFirst ? firstWeekday : (firstWeekday + 6) % 7
  // What the calendar is for: the days that cost the most
  const topDays = Object.entries(dailyTotals).sort((x, y) => y[1] - x[1]).slice(0, 3)
  const legendBorder = '1px solid var(--aurora-gline)'

  return (
    <GlassCard radius={20} style={{ height: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', ...(onFold && { padding: FOLD_CARD_PADDING }) }}>
      {onFold
        ? <FoldHead title={t.dashboard.heatmapTitle} open onToggle={onFold} />
        : <h3 className="card-title" style={{ marginBottom: 4 }}>{t.dashboard.heatmapTitle}</h3>}
      <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', marginBottom: 12 }}>
        {monthLabel}
      </p>

      {/* Month calendar — day cells color-coded by daily spend severity */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 5, marginBottom: 6 }}>
        {weekdayLabels.map(d => (
          <div key={d} style={{ textAlign: 'center', fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, color: 'var(--aurora-faint)' }}>{d}</div>
        ))}
      </div>
      {/* Beside a taller donut card the weeks grow (up to 62 px) instead of leaving a hole */}
      <div className="heat-weeks" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gridAutoRows: 'minmax(34px, 1fr)', gap: 5, flex: '1 1 auto', maxHeight: Math.ceil((leadingBlanks + daysInMonth) / 7) * 67 }}>
        {Array.from({ length: leadingBlanks }, (_, i) => <div key={`blank-${i}`} />)}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const day = i + 1
          const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
          const amount = dailyTotals[dateStr] || 0
          const hasSpend = amount > 0
          const isToday = todayDay === day
          const isSelected = lastClickedDay === dateStr
          const isFuture = dateStr > todayStr
          const noSpendDay = !hasSpend && !isFuture && !isToday && (!trackingStart || dateStr >= trackingStart)

          return (
            <div
              key={day}
              style={{
                minHeight: 34,
                borderRadius: 8,
                background: hasSpend ? severityColor(amount) : 'var(--aurora-glass)',
                cursor: hasSpend ? 'pointer' : 'default',
                border: isSelected ? '1.5px solid #F59E0B' : isToday ? '1.5px solid var(--aurora-violet)' : isFuture ? '1px dashed var(--aurora-gline)' : noSpendDay ? '1px solid color-mix(in srgb, var(--aurora-emerald) 45%, transparent)' : '1px solid transparent',
                opacity: isFuture ? 0.5 : 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 13,
                fontWeight: 600,
                fontFamily: "'Outfit', sans-serif",
                color: hasSpend ? heatInk(heatLevelIn(amount, th)) : isToday ? 'var(--aurora-violet-text)' : noSpendDay ? 'var(--aurora-emerald)' : 'var(--aurora-faint)',
                position: 'relative',
                transition: 'transform 0.12s',
              }}
              onMouseEnter={e => {
                if (hasSpend) {
                  (e.currentTarget as HTMLElement).style.transform = 'scale(1.12)'
                  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
                  setTooltip({
                    date: dateStr,
                    amount,
                    x: rect.left + rect.width / 2,
                    y: rect.top - 8,
                    dayExpenses: dailyExpenses[dateStr] ?? [],
                  })
                }
              }}
              onMouseLeave={e => {
                (e.currentTarget as HTMLElement).style.transform = 'scale(1)'
                setTooltip(null)
              }}
              onClick={() => {
                if (amount === 0) return
                if (lastClickedDay === dateStr) {
                  if (onNavigate) onNavigate('variable-expenses')
                  setLastClickedDay(null)
                } else {
                  setLastClickedDay(dateStr)
                }
              }}
              onTouchStart={e => {
                if (amount > 0) {
                  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
                  setTooltip({
                    date: dateStr,
                    amount,
                    x: rect.left + rect.width / 2,
                    y: rect.top - 8,
                    dayExpenses: dailyExpenses[dateStr] ?? [],
                  })
                  setTimeout(() => setTooltip(null), 2500)
                }
              }}
            >
              {day}
            </div>
          )
        })}
      </div>

      {topDays.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 13, fontWeight: 600, color: 'var(--aurora-hi)', margin: '0 0 6px' }}>{t.dashboard.heatmapTopDays}</p>
          {topDays.map(([date, amount]) => (
            <div key={date} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', fontFamily: "'Manrope', sans-serif", fontSize: 13 }}>
              <span style={{ width: 9, height: 9, borderRadius: 3, background: severityColor(amount), flexShrink: 0 }} />
              <span style={{ flex: 1, color: 'var(--aurora-lo)' }}>{formatLongDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
              <span style={{ fontFamily: "'Outfit', sans-serif", fontWeight: 700, color: 'var(--aurora-hi)' }}>{formatAmount(amount)}</span>
            </div>
          ))}
        </div>
      )}

      {/* Legend */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', marginTop: 'auto', paddingTop: 14, flexWrap: 'wrap' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 3, background: heatBg(1), display: 'inline-block' }} />{t.dashboard.heatmapUpTo.replace('{amount}', formatAmountWhole(th.medium))}</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 3, background: heatBg(2), display: 'inline-block' }} />{t.dashboard.heatmapRange.replace('{from}', formatAmountWhole(th.medium)).replace('{to}', formatAmountWhole(th.large))}</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 3, background: heatBg(3), display: 'inline-block' }} />{t.dashboard.heatmapFrom.replace('{amount}', formatAmountWhole(th.large))}</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 3, background: 'transparent', border: '1.5px solid color-mix(in srgb, var(--aurora-emerald) 60%, transparent)', display: 'inline-block' }} />{t.dashboard.heatmapNoSpend}</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 5, marginLeft: 'auto' }}><span style={{ width: 9, height: 9, borderRadius: 3, background: 'transparent', border: '1.5px solid var(--aurora-violet)', display: 'inline-block' }} />{t.dashboard.heatmapToday}</span>
      </div>

      {/* Tooltip — portaled to <body> because GlassCard's backdrop-filter
          establishes a containing block for position:fixed descendants,
          which would otherwise place this at the wrong on-screen spot
          instead of anchored to the hovered cell. */}
      {tooltip && createPortal(
        <div
          style={{
            position: 'fixed',
            left: tooltip.x,
            top: tooltip.y,
            transform: 'translateX(-50%) translateY(-100%)',
            background: 'var(--aurora-panel)',
            border: legendBorder,
            borderRadius: 10,
            padding: '8px 12px',
            fontSize: 13,
            fontFamily: "'Manrope', sans-serif",
            color: 'var(--aurora-hi)',
            pointerEvents: 'none',
            zIndex: 9999,
            minWidth: 160,
            maxWidth: 220,
            boxShadow: '0 4px 16px rgba(0,0,0,0.3)',
          }}
        >
          <div style={{ fontWeight: 700, marginBottom: 4 }}>{formatLongDate(tooltip.date, { weekday: 'short', day: 'numeric', month: 'long' })}</div>
          <div style={{ color: 'var(--aurora-expense)', fontWeight: 600, marginBottom: 6, fontFamily: "'Outfit', sans-serif" }}>
            −{formatAmount(tooltip.amount)}
          </div>
          {tooltip.dayExpenses.slice(0, 3).map((exp, i) => {
            const cat = ownCategory(categories, exp)
            const Icon = CATEGORY_ICON_MAP[cat?.icon ?? ''] ?? Tag
            return (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                <Icon size={13} color={cat?.color ?? 'var(--aurora-faint)'} strokeWidth={1.8} style={{ flexShrink: 0 }} />
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--aurora-lo)', fontSize: 13 }}>
                  {exp.note || '—'}
                </span>
                <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 13, color: 'var(--aurora-expense)', flexShrink: 0 }}>
                  -{formatAmount(exp.amount)}
                </span>
              </div>
            )
          })}
          {tooltip.dayExpenses.length > 3 && (
            <div style={{ color: 'var(--aurora-faint)', fontSize: 13, marginTop: 4 }}>
              {pluralText(tooltip.dayExpenses.length - 3, t.dashboard.heatmapMoreItems, locale)}
            </div>
          )}
        </div>,
        document.body
      )}
    </GlassCard>
  )
}
