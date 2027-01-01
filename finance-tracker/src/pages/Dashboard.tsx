import { Fragment, useState, useMemo, useCallback, useEffect } from 'react'
import { PageHead } from '../components/PageHead'
import { MonthSwipe } from '../components/MonthSwipe'
import { CompactModal } from '../components/CompactModal'
import { DateInput } from '../components/DateInput'
import { useQuery } from '@tanstack/react-query'
import { CalendarRange, CheckCircle2, SlidersHorizontal, Tag } from 'lucide-react'
import { ExpenseHeatmap } from '../components/ExpenseHeatmap'
import { CategoryDonutCard } from '../components/CategoryDonutCard'
import { MonthCloseStrip } from '../components/MonthCloseStrip'
import { ForecastCard, type ForecastRow } from '../components/ForecastCard'
import { GlassCard } from '../components/GlassCard'
import { BalanceCard } from '../components/BalanceCard'
import { SavingsCard } from '../components/SavingsCard'
import { budgetPace, fixedToCome } from '../utils/budgetPace'
import { ListSkeleton, QueryError, Skeleton } from '../components/QueryState'
import { SubscriptionSuggestions } from '../components/SubscriptionSuggestions'
import { setFixedPrefill } from '../utils/fixedPrefill'
import { ownCategory } from '../utils/ownCategory'
import { CATEGORY_ICON_MAP } from '../utils/categoryIcons'
import { useIncomes } from '../hooks/useIncomes'
import { useFixedExpenses, isFixedExpenseDue, isEndedInMonth, occursInMonth } from '../hooks/useFixedExpenses'
import { monthForecast } from '../utils/monthForecast'
import { cashFlowOutlook } from '../utils/cashFlow'
import { useVariableExpenses } from '../hooks/useVariableExpenses'
import { useCategories } from '../hooks/useCategories'
import { useFormatters } from '../hooks/useFormatters'
import { useTranslation } from '../i18n'
import { countdownBadge as countdownBadgeOf } from '../utils/countdown'
import { pluralText } from '../utils/plural'
import { useAuth } from '../context/AuthContext'
import { getSummaryCards } from '../api/transactions'
import { updateUserSettings } from '../api/auth'
import { FoldHead } from '../components/FoldHead'
import { BudgetAttentionCard, type BudgetPart } from '../components/BudgetAttentionCard'
import { CategorySummaryCard } from '../components/CategorySummaryCard'
import { useBudgetStatus } from '../hooks/useBudgetStatus'
import { useSharedBudgets } from '../hooks/useSharedBudgets'
import { useSavings } from '../hooks/useSavings'
import { useHousehold } from '../hooks/useHousehold'
import { MemberAvatar } from '../components/MemberAvatar'
import type { Page } from '../App'
import type { FixedExpense } from '../types'
import { todayISO, toLocalISO } from '../utils/format'
import { FirstRunChecklist } from '../components/FirstRunChecklist'
import { OverviewArranger } from '../components/OverviewArranger'
import { OverviewBoard } from '../components/OverviewBoard'
import { usePaymentsThatFit } from '../hooks/usePaymentsThatFit'
import { useIsDesktop } from '../hooks/useIsDesktop'
import { subscribeArrange } from '../utils/addFormEvents'
import { loadDesktop, loadLayout, OVERVIEW_CARDS, saveDesktop, saveLayout, type DesktopLayout, type OverviewCard, type OverviewLayout } from '../utils/overviewLayout'

const FALLBACK_COLOR = '#6b7280'

function catBg(color: string) {
  return color + '26'
}


// ─────────────────────────────────────────────────────────────────────────────

interface DashboardProps {
  month: number
  year: number
  onNavigate: (page: Page) => void
  dashView: 'personal' | 'family'
  onMonthChange: (month: number, year: number) => void
  /** Present while a new account is offered a budget template (see App). */
  budgetTemplateOffer?: { onOpen: () => void; onDismiss: () => void }
}

export function Dashboard({ month, year, onNavigate, dashView, onMonthChange, budgetTemplateOffer }: DashboardProps) {
  const [showTrackingModal, setShowTrackingModal] = useState(false)
  // Phone: the charts start as a short summary / one row and open in place
  const [donutOpen, setDonutOpen] = useState(false)
  const [heatmapOpen, setHeatmapOpen] = useState(false)
  // Which cards show and in what order: the phone and the computer keep their own
  const isWide = useIsDesktop()
  const [phoneLayout, setPhoneLayout] = useState(loadLayout)
  const [desktopLayout, setDesktopLayout] = useState(loadDesktop)
  const changePhoneLayout = (next: OverviewLayout) => { saveLayout(next); setPhoneLayout(next) }
  const changeDesktopLayout = (next: DesktopLayout) => { saveDesktop(next); setDesktopLayout(next) }
  const [arranging, setArranging] = useState(false)
  const closeArranger = useCallback(() => setArranging(false), [])
  useEffect(() => subscribeArrange(() => setArranging(open => !open)), [])
  const [trackingDate, setTrackingDate] = useState(() => todayISO())
  const [trackingSaving, setTrackingSaving] = useState(false)

  // Family view lists every sharing member's rows; the server falls back to the
  // caller's own rows when they have no household / sharing is off.
  const { incomes: allIncomes, transfers: incomeTransfers, isLoading: incLoading, isError: incError, refetch: incRetry } = useIncomes(month, year, dashView)
  const { fixedExpenses: allMonthFixedExpenses, isLoading: fixLoading, isError: fixError, refetch: fixRetry } = useFixedExpenses(month, year, dashView)
  const { fixedExpenses: allFixedExpenses } = useFixedExpenses(undefined, undefined, dashView)
  const { variableExpenses: allVariableExpenses, transfers: expenseTransfers, isLoading: varLoading, isError: varError, refetch: varRetry } = useVariableExpenses(month, year, dashView)
  const { categories } = useCategories()
  // A fixed expense only counts once its due day in the viewed month has
  // actually passed — see isFixedExpenseDue.
  const fixedExpenses = useMemo(() =>
    allMonthFixedExpenses.filter(f => isFixedExpenseDue(f.dayOfMonth, month, year)),
  [allMonthFixedExpenses, month, year])
  const { goals: savingsGoals, reload: reloadSavings } = useSavings()
  const { formatAmount, formatLongDate } = useFormatters()
  const { t, locale } = useTranslation()
  const { user, refreshUser } = useAuth()
  const householdEnabled = user?.household_enabled ?? false
  const { members } = useHousehold()
  // Family view mixes every member's bills: tag them with the owner and don't
  // offer 'show all' (the Výdavky module only lists the user's own).
  const familyView = householdEnabled && dashView === 'family'
  const ownerOf = (ownerId?: string) => members.find(m => m.id === ownerId)
  // A shared category's limit is common, so also "Moje" measures it against the
  // whole family: own spend against the family's limit promised money that was gone.
  const sharesBudget = householdEnabled && categories.some(c => c.shared && (c.budgetLimit ?? 0) > 0)
  const budgetScope = sharesBudget ? 'family' : dashView
  const { variableExpenses: budgetVariable, isLoading: budgetVarLoading, isError: budgetVarError, refetch: budgetVarRetry } = useVariableExpenses(month, year, budgetScope)
  const { fixedExpenses: budgetMonthFixed, isLoading: budgetFixLoading, isError: budgetFixError, refetch: budgetFixRetry } = useFixedExpenses(month, year, budgetScope)
  const budgetDueFixed = useMemo(() => budgetMonthFixed.filter(f => isFixedExpenseDue(f.dayOfMonth, month, year)), [budgetMonthFixed, month, year])
  const budgetStatuses = useBudgetStatus({ categories, variableExpenses: budgetVariable, fixedExpenses: budgetDueFixed, month, year, family: sharesBudget })
  // "Moje": who spent how much of the shared categories
  const { familySplit } = useSharedBudgets(categories, month, year)
  const budgetSplit = useMemo(() => {
    if (!sharesBudget || familyView) return undefined
    const parts = budgetStatuses.filter(b => categories.find(c => c.id === b.categoryId)?.shared).map(b => familySplit({ name: b.categoryName }))
    return (parts[0] ?? []).map((m, i) => ({ ...m, amount: parts.reduce((n, p) => n + p[i].amount, 0) }))
  }, [sharesBudget, familyView, budgetStatuses, categories, familySplit])
  // Every category with a limit: the grouped budget card picks what needs
  // attention (over → near), lists "as planned" ones and folds the rest into one line
  const limitedBudgetStatuses = useMemo(() => budgetStatuses.filter(b => b.limit > 0), [budgetStatuses])
  const incomes = useMemo(() =>
    householdEnabled && dashView === 'personal'
      ? allIncomes.filter(i => i.created_by === user?.id || !i.created_by)
      : allIncomes,
  [householdEnabled, dashView, allIncomes, user?.id])

  const variableExpenses = useMemo(() =>
    householdEnabled && dashView === 'personal'
      ? allVariableExpenses.filter(e => e.created_by === user?.id || !e.created_by)
      : allVariableExpenses,
  [householdEnabled, dashView, allVariableExpenses, user?.id])

  // A recurring income counts once its payday in the viewed month has arrived,
  // like a fixed expense on its due day (the server cards use the same rule).
  // `plannedIncome` is the whole month's income, used by the forecast.
  const plannedIncome = useMemo(() => incomes.reduce((s, i) => s + i.amount, 0), [incomes])
  const totalIncome = useMemo(() => incomes
    .filter(i => !i.recurring || isFixedExpenseDue(Number(i.date.slice(8, 10)) || 1, month, year))
    .reduce((s, i) => s + i.amount, 0), [incomes, month, year])
  const totalFixed = useMemo(() => fixedExpenses.reduce((s, f) => s + f.amount, 0), [fixedExpenses])
  const totalVariable = useMemo(() => variableExpenses.reduce((s, v) => s + v.amount, 0), [variableExpenses])
  const totalExpenses = totalFixed + totalVariable
  const balance = totalIncome - totalExpenses

  // Grouped by category NAME: in the family view the rows include other members'
  // expenses, whose category ids belong to their own categories. Our own
  // category supplies the colour/icon when the name matches, otherwise the data
  // the API returned for the row is used.
  const pieData = useMemo(() => {
    const ownByName = new Map(categories.map(c => [c.name.trim().toLowerCase(), c]))
    const groups = new Map<string, { name: string; icon: string | null | undefined; color: string; value: number }>()
    const add = (row: { categoryName?: string | null; categoryIcon?: string | null; categoryColor?: string | null; amount: number }) => {
      // Rows without a category get their own slice: the centre shows all
      // expenses, so leaving them out made every percentage too high.
      const label = (row.categoryName ?? '').trim() || t.annual.noCategory
      const key = label.toLowerCase()
      const own = ownByName.get(key)
      const group = groups.get(key) ?? {
        name: own?.name ?? label,
        icon: own?.icon ?? row.categoryIcon,
        color: own?.color ?? row.categoryColor ?? '#6B7280',
        value: 0,
      }
      group.value += row.amount
      groups.set(key, group)
    }
    variableExpenses.forEach(add)
    fixedExpenses.forEach(add)
    return [...groups.values()].filter(d => d.value > 0)
  }, [categories, variableExpenses, fixedExpenses, t])


  const { data: summaryCards = null, isLoading: sumLoading, isError: sumError, refetch: sumRetry } = useQuery({
    queryKey: ['summaryCards', year, month, dashView],
    queryFn: () => getSummaryCards(year, month, dashView),
    enabled: !!user,
  })

  // Loading / error must not look like "no data" (0,00 €, "Žiadne výdavky").
  const dashLoading = incLoading || fixLoading || varLoading || (sumLoading && !summaryCards)
  const dashFailed = !dashLoading && (incError || fixError || varError || (sumError && !summaryCards))
  const retryDash = () => Promise.all([incRetry(), fixRetry(), varRetry(), sumRetry()])

  const now = new Date()
  const daysInMonth = new Date(year, month, 0).getDate()
  const isCurrentMonth = month === now.getMonth() + 1 && year === now.getFullYear()
  const isFutureMonth = year > now.getFullYear() || (year === now.getFullYear() && month > now.getMonth() + 1)
  const dayOfMonth = isCurrentMonth ? now.getDate() : daysInMonth


  // O8: one colour rule (utils/countdown): red overdue / today, amber tomorrow, else neutral
  const countdownBadge = (daysUntil: number) => countdownBadgeOf(daysUntil, t.expenses.fixed.countdown, locale)

  const { upcomingAll, upcomingNext } = useMemo(() => {
    const n = new Date()
    const today = new Date(n.getFullYear(), n.getMonth(), n.getDate())
    // Whole viewed month is before the real current month → everything in it is already paid
    const isPastMonth = year < n.getFullYear() || (year === n.getFullYear() && month < n.getMonth() + 1)
    const isFuture = year > n.getFullYear() || (year === n.getFullYear() && month > n.getMonth() + 1)
    const viewedYM = `${year}-${String(month).padStart(2, '0')}`
    // The price valid in the month it falls due (a change may start next month)
    const priceIn = (e: FixedExpense, ym: string) => [...(e.history ?? [])].reverse().find(h => h.from <= ym)?.amount ?? e.amount
    const ofMonth = allFixedExpenses
      .filter(e => !isFuture || occursInMonth(e, month))
      .map(e => {
        // The real next due date: this month when the day is still ahead, otherwise
        // next month — each clamped to its own month's length (31st → 30th / 28th).
        const dueIn = (y: number, m0: number) => new Date(y, m0, Math.min(e.dayOfMonth, new Date(y, m0 + 1, 0).getDate()))
        // (for a quarterly / yearly item: the next month it is charged in)
        let due = isFuture ? dueIn(year, month - 1) : dueIn(today.getFullYear(), today.getMonth())
        for (let step = 1; !isFuture && step <= 12 && (due < today || !occursInMonth(e, due.getMonth() + 1)); step++) {
          due = dueIn(today.getFullYear(), today.getMonth() + step)
        }
        const dueYM = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}`
        return { ...e, amount: isPastMonth ? e.amount : priceIn(e, dueYM), dueYM, dueDate: toLocalISO(due), daysUntil: Math.round((due.getTime() - today.getTime()) / 86400000), paid: isPastMonth, paidToday: !isPastMonth && due.getTime() === today.getTime() }
      })
      .filter(e => isPastMonth || !isEndedInMonth(e.endedOn, e.dueYM))
      // Only payments of the viewed month; the next month's are listed apart
      .filter(e => isPastMonth || e.dueYM === viewedYM)
      .sort((a, b) => isPastMonth ? a.dayOfMonth - b.dayOfMonth : a.daysUntil - b.daysUntil)
    // Desktop, running month: when it has fewer payments left than fit, the next month's follow
    const nextY = today.getMonth() === 11 ? today.getFullYear() + 1 : today.getFullYear()
    const nextM = (today.getMonth() + 1) % 12 + 1
    const nextYM = `${nextY}-${String(nextM).padStart(2, '0')}`
    const ofNext = isPastMonth || isFuture ? [] : allFixedExpenses
      .filter(e => occursInMonth(e, nextM) && !isEndedInMonth(e.endedOn, nextYM))
      .map(e => {
        const due = new Date(nextY, nextM - 1, Math.min(e.dayOfMonth, new Date(nextY, nextM, 0).getDate()))
        return { ...e, amount: priceIn(e, nextYM), dueYM: nextYM, dueDate: toLocalISO(due), daysUntil: Math.round((due.getTime() - today.getTime()) / 86400000), paid: false, paidToday: false }
      })
      .sort((a, b) => a.daysUntil - b.daysUntil)
    return { upcomingAll: ofMonth, upcomingNext: ofNext }
  }, [allFixedExpenses, year, month])
  const upcomingWide = [...upcomingAll, ...upcomingNext]
  const [gridRef, paymentsShown] = usePaymentsThatFit(upcomingWide.length)
  // Still to pay in the real current month (all of them, not only the four shown).
  // Today's payment is already in the paid total (isFixedExpenseDue), so it is not
  // waiting any more: this sum equals the forecast's "ešte čaká".
  const dueThisMonth = upcomingAll
    .filter(e => !e.paid && !e.paidToday && e.dueYM === todayISO().slice(0, 7))
    .reduce((sum, e) => sum + e.amount, 0)

  async function handleSaveTrackingDate() {
    if (!trackingDate) return
    setTrackingSaving(true)
    try {
      await updateUserSettings({ trackingStartDate: trackingDate })
      await refreshUser()
      setShowTrackingModal(false)
    } catch { /* non-critical */ }
    finally { setTrackingSaving(false) }
  }

  // ── Right panel urgency + severity tinting ─────────────────────────────────

  // ── Forecast (end-of-month prediction) ──────────────────────────────────────
  // Fixed bills count once; only variable spending up to today is extrapolated,
  // and expenses already entered with a later date count once (see monthForecast).
  const todayKey = todayISO()
  const variableSoFar = isFutureMonth ? 0 : variableExpenses.filter(v => !isCurrentMonth || v.date <= todayKey).reduce((s, v) => s + v.amount, 0)
  const forecastInput = {
    income: plannedIncome,
    fixedPaid: totalFixed,
    fixedPending: allMonthFixedExpenses.filter(f => !isFixedExpenseDue(f.dayOfMonth, month, year)).reduce((s, f) => s + f.amount, 0),
    variable: variableSoFar,
    variablePlanned: totalVariable - variableSoFar,
    day: dayOfMonth,
    daysInMonth,
  }
  const forecast = monthForecast(forecastInput)

  // Outlook of the account for the rest of the running month: where the total
  // balance bottoms out before the next income. The server's balance already
  // contains one-off rows dated later this month, so those are taken out first
  // and applied on their own day instead.
  const lowestAhead = (() => {
    if (!isCurrentMonth || !summaryCards) return null
    const dayOf = (iso: string) => Number(iso.slice(8, 10)) || 1
    // Transfers dated later are in the balance too, so they move on their day as well
    const laterVariable = [...variableExpenses, ...expenseTransfers].filter(v => v.date > todayKey)
    const laterOneOffIncome = [...incomes, ...incomeTransfers].filter(i => !i.recurring && i.date > todayKey)
    const events = [
      ...allMonthFixedExpenses.filter(f => !isFixedExpenseDue(f.dayOfMonth, month, year)).map(f => ({ day: f.dayOfMonth, amount: -f.amount })),
      ...incomes.filter(i => i.recurring && !isFixedExpenseDue(dayOf(i.date), month, year)).map(i => ({ day: dayOf(i.date), amount: i.amount })),
      ...laterVariable.map(v => ({ day: dayOf(v.date), amount: -v.amount })),
      ...laterOneOffIncome.map(i => ({ day: dayOf(i.date), amount: i.amount })),
    ]
    const balanceToday = summaryCards.balance
      + laterVariable.reduce((s, v) => s + v.amount, 0)
      - laterOneOffIncome.reduce((s, i) => s + i.amount, 0)
    return cashFlowOutlook({ balanceToday, today: dayOfMonth, daysInMonth, events, variablePerDay: forecast.variablePerDay })
  })()

  const predictedBalance = forecast.balance
  const predictedBalanceText = `${predictedBalance >= 0 ? '+' : ''}${formatAmount(predictedBalance)}`
  const predictedBalanceColor = predictedBalance >= 0 ? 'var(--aurora-emerald)' : 'var(--aurora-rose)'

  // ── Shared JSX blocks ──────────────────────────────────────────────────────

  // summaryCards reflects the current dashView scope (personal|family) once loaded.
  // While loading/on error, only fall back to the client-computed totals for the
  // personal view — those are already correctly scoped; there's no equivalent
  // client-side "family" total to fall back to, so avoid silently showing personal
  // data under a "Rodinné" label.
  const heroBalance = summaryCards?.balance ?? (dashView === 'personal' ? balance : 0)
  const heroIncome = summaryCards?.income ?? (dashView === 'personal' ? totalIncome : 0)
  const heroExpenses = summaryCards?.expenses ?? (dashView === 'personal' ? totalExpenses : 0)
  const heroSection = (
    <BalanceCard
      month={month} year={year} scope={dashView}
      balance={heroBalance} income={heroIncome} expenses={heroExpenses}
      loading={dashLoading} failed={dashFailed} onRetry={retryDash}
      onMonthChange={onMonthChange}
    />
  )

  // Monthly charges that look like subscriptions: one collapsed row under the
  // balance; adding one continues on the Fixed page
  const subscriptionHints = dashView === 'personal'
    ? <SubscriptionSuggestions max={2} onAdd={sub => { setFixedPrefill(sub); onNavigate('fixed-expenses') }} />
    : null

  const pieChartCard = (
    dashLoading || dashFailed ? (
      <GlassCard radius={20} style={{ padding: 20 }}>
        <div role={dashLoading ? 'status' : undefined} aria-busy={dashLoading || undefined} aria-label={dashLoading ? t.common.loading : undefined} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
          <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-hi)', fontWeight: 600 }}>{t.dashboard.expensesByCategory}</div>
          {dashLoading
            ? <Skeleton width={180} height={180} radius={90} />
            : <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', margin: '40px 0' }}>{t.common.loadFailed}</p>}
        </div>
      </GlassCard>
    ) : (
      <CategoryDonutCard data={pieData} title={t.dashboard.expensesByCategory} total={totalExpenses} />
    )
  )

  const heatmapCardOf = (onFold?: () => void) => (
    <ExpenseHeatmap
      expenses={variableExpenses}
      month={month}
      year={year}
      categories={categories}
      onNavigate={onNavigate}
      onFold={onFold}
    />
  )

  const upcomingCardOf = (upcomingFixed: typeof upcomingAll) => (
      <GlassCard radius={20}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 12 }}>
          <h3 className="card-title">{t.dashboard.upcomingPayments}</h3>
          {upcomingFixed.length > 0 && !familyView && (
            <button
              onClick={() => onNavigate('fixed-expenses')}
              className="card-link hit-44"
            >
              {t.dashboard.showAll}
            </button>
          )}
        </div>
        {upcomingFixed.length > 0 ? (
          // A flat list (rows split by a hairline) — a glass card per payment
          // nested in the glass panel cost the names their width ("365 inves…")
          <div className="pay-list" style={{ display: 'flex', flexDirection: 'column' }}>
            {upcomingFixed.map((fe, i) => {
              const badge = fe.paid ? { text: t.expenses.paid, color: 'var(--aurora-emerald)', bg: 'rgba(52,211,153,0.15)' }
                : fe.paidToday ? { text: t.dashboard.paidToday, color: 'var(--aurora-emerald)', bg: 'color-mix(in srgb, var(--aurora-emerald) 15%, transparent)' }
                : countdownBadge(fe.daysUntil)
              const cat = ownCategory(categories, fe)
              const color = cat?.color ?? FALLBACK_COLOR
              const Icon = CATEGORY_ICON_MAP[cat?.icon ?? ''] ?? Tag
              const owner = familyView ? ownerOf(fe.ownerId) : undefined
              return (
                <div key={`${fe.id ?? fe.label}-${fe.dueYM}`} className="pay-row" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0', borderTop: i > 0 ? '1px solid var(--aurora-gline)' : 'none' }}>
                  <div style={{ width: 32, height: 32, borderRadius: 10, background: catBg(color), display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Icon size={15} color={color} strokeWidth={1.8} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, color: 'var(--aurora-hi)', lineHeight: 1.25, overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{fe.label}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '2px 6px', flexWrap: 'wrap', marginTop: 3, fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', whiteSpace: 'nowrap' }}>
                      {!fe.paid && <span>{formatLongDate(fe.dueDate, { day: 'numeric', month: 'numeric' })}</span>}
                      <span style={{ fontWeight: 600, color: badge.color, background: badge.bg, padding: '1px 6px', borderRadius: 20 }}>{badge.text}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 700, color: 'var(--aurora-expense)', fontVariantNumeric: 'tabular-nums' }}>
                      {formatAmount(fe.amount)}
                    </span>
                    {owner && (
                      // Who pays it (family view); the name is in the tooltip
                      <span title={owner.name} aria-label={owner.name} style={{ display: 'flex' }}>
                        <MemberAvatar userId={owner.id} userName={owner.name} size={24} avatarUrl={owner.avatar_url} />
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
            {dueThisMonth > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, paddingTop: 9, borderTop: '1px solid var(--aurora-gline)', fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)' }}>
                <span>{t.dashboard.dueThisMonthTotal}</span>
                <span style={{ fontFamily: "'Outfit', sans-serif", fontWeight: 700, color: 'var(--aurora-hi)', fontVariantNumeric: 'tabular-nums' }}>{formatAmount(dueThisMonth)}</span>
              </div>
            )}
          </div>
        ) : allMonthFixedExpenses.length > 0 ? (
          // The month has fixed payments and none is left: say they are paid
          <p style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, color: 'var(--aurora-hi)', margin: 0 }}>
            <CheckCircle2 size={17} color="var(--aurora-emerald)" strokeWidth={2} aria-hidden style={{ flexShrink: 0 }} />
            {t.dashboard.allPaidThisMonth}
          </p>
        ) : (
          <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', margin: 0 }}>{t.dashboard.noUpcomingPayments}</p>
        )}
      </GlassCard>
  )

  // Pace only for the running month: a closed one is simply spent, a future one empty
  const budgetRunning = isCurrentMonth && !dashLoading && !budgetVarLoading && !budgetFixLoading
  const budgetFailed = (budgetVarError || budgetFixError) && budgetVariable.length + budgetMonthFixed.length === 0
  const budgetPartOf = (id: BudgetPart['id'], items: typeof limitedBudgetStatuses, split?: BudgetPart['split']): BudgetPart => {
    const fixed = { statuses: items, categories, monthFixed: budgetMonthFixed, dueFixed: budgetDueFixed, family: sharesBudget }
    return {
      id, items, split,
      expected: budgetRunning ? budgetPace({ ...fixed, day: dayOfMonth, daysInMonth }) : undefined,
      fixedToCome: budgetRunning ? fixedToCome(fixed) : 0,
    }
  }
  // "Moje": own categories and the shared ones are two budgets. "Rodinné": only
  // the shared ones, the others are nobody else's business.
  const isSharedBudget = (b: { categoryId: string }) => sharesBudget && !!categories.find(c => c.id === b.categoryId)?.shared
  const budgetParts = budgetVarLoading || budgetFixLoading || budgetFailed ? [] : [
    ...(sharesBudget && familyView ? [] : [budgetPartOf('own', limitedBudgetStatuses.filter(b => !isSharedBudget(b)))]),
    budgetPartOf('shared', limitedBudgetStatuses.filter(isSharedBudget), budgetSplit),
  ]
  const openCategory = (id: string) => {
    try { sessionStorage.setItem('finvu_focus_category', id) } catch { /* private mode */ }
    onNavigate('categories')
  }
  const budgetCard = (
      <BudgetAttentionCard
        daysLeft={budgetRunning ? daysInMonth - dayOfMonth : undefined}
        onOpenCategory={openCategory}
        title={t.dashboard.budget}
        parts={budgetParts}
        categories={categories}
        empty={budgetVarLoading || budgetFixLoading ? <ListSkeleton /> : budgetFailed ? <QueryError onRetry={() => { void budgetVarRetry(); void budgetFixRetry() }} /> : (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', margin: 0 }}>{t.dashboard.noLimits}</p>
            <button
              onClick={() => onNavigate('categories')}
              style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, color: 'var(--aurora-violet-text)', background: 'color-mix(in srgb, var(--aurora-violet) 14%, transparent)', border: '1px solid color-mix(in srgb, var(--aurora-violet) 25%, transparent)', padding: '4px 8px', borderRadius: 8, cursor: 'pointer' }}
            >
              {t.dashboard.setLimits}
            </button>
          </div>
        )}
      />
  )

  const monthLast = `${year}-${String(month).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`

  // K1: the forecast as its calculation. Income and fixed are the whole month
  // (received / still to come), variable = so far + the rest at today's pace.
  const fixedPending = forecastInput.fixedPending
  const variableRest = Math.max(0, forecast.expenses - totalFixed - fixedPending - variableSoFar)
  const minus = (n: number) => `−${formatAmount(Math.abs(n))}`
  const forecastRows: ForecastRow[] = [
    {
      label: t.dashboard.fcIncome,
      sub: plannedIncome > totalIncome ? t.dashboard.fcIncomeSub.replace('{got}', formatAmount(totalIncome)).replace('{due}', formatAmount(plannedIncome - totalIncome)) : undefined,
      amount: `+${formatAmount(plannedIncome)}`,
      tone: 'income',
    },
    {
      label: t.dashboard.fcFixed,
      sub: fixedPending > 0 ? t.dashboard.fcFixedSub.replace('{paid}', formatAmount(totalFixed)).replace('{due}', formatAmount(fixedPending)) : undefined,
      amount: minus(totalFixed + fixedPending),
    },
    { label: t.dashboard.fcLeft, amount: formatAmount(plannedIncome - totalFixed - fixedPending), tone: 'subtotal' },
    isCurrentMonth
      ? { label: t.dashboard.fcVarSoFar, sub: pluralText(dayOfMonth, t.dashboard.fcDays, locale), amount: minus(variableSoFar) }
      : { label: t.dashboard.fcVarAll, amount: minus(isFutureMonth ? totalVariable : variableSoFar) },
    ...(isCurrentMonth ? [{ label: t.dashboard.fcVarRest, sub: t.dashboard.fcVarRestSub, amount: minus(variableRest), tone: 'estimate' as const }] : []),
  ]
  const forecastCardOf = (floating: boolean) => (
      <ForecastCard
        floating={floating}
        title={isCurrentMonth || isFutureMonth ? t.dashboard.forecastTitle : t.dashboard.monthEnd}
        note={isCurrentMonth ? pluralText(daysInMonth - dayOfMonth, t.dashboard.daysLeft, locale) : undefined}
        rows={forecastRows}
        resultLabel={(isCurrentMonth || isFutureMonth ? t.dashboard.fcResultEndEstimate : t.dashboard.fcResultEnd).replace('{month}', t.dashboard.monthsLower[month - 1])}
        resultText={predictedBalanceText}
        resultColor={predictedBalanceColor}
        end={lowestAhead ? {
          label: t.dashboard.fcEndBalance.replace('{date}', formatLongDate(monthLast, { day: 'numeric', month: 'numeric' })),
          text: `≈ ${lowestAhead.end < 0 ? '−' : ''}${formatAmount(Math.abs(lowestAhead.end))}`,
        } : undefined}
      />
  )

  const savingsCardOf = (wide: boolean) => user?.savings_enabled && savingsGoals.length > 0 && (
    <SavingsCard wide={wide} goals={savingsGoals} onShowAll={() => onNavigate('savings')} onChanged={reloadSavings} />
  )

  // U11: days 1–7, under the hero, leads to the month close (hidden once opened or closed)
  const monthCloseStrip = <MonthCloseStrip onOpen={() => onNavigate('month-close')} />

  // Phone: every card is short, the detail opens in place (audit 2026-12-28)
  const topSpendingTitle = familyView ? t.dashboard.topSpendingFamily : t.dashboard.topSpending
  const mobileDonut = dashLoading || dashFailed || pieData.length === 0 ? pieChartCard
    : donutOpen ? <CategoryDonutCard data={pieData} title={topSpendingTitle} total={totalExpenses} onFold={() => setDonutOpen(false)} />
    : <CategorySummaryCard data={pieData} title={topSpendingTitle} onOpen={() => setDonutOpen(true)} />
  const mobileHeatmap = heatmapOpen ? heatmapCardOf(() => setHeatmapOpen(false)) : (
    <GlassCard radius={20} style={{ padding: '4px 16px' }}>
      <FoldHead title={t.dashboard.heatmapTitle} open={false} onToggle={() => setHeatmapOpen(true)} />
    </GlassCard>
  )

  const available = OVERVIEW_CARDS.filter(c => c !== 'savings' || !!savingsCardOf(false))
  const phoneCards = phoneLayout.order.filter(c => available.includes(c) && !phoneLayout.hidden.includes(c))
  const onDesktop = (c: OverviewCard) => available.includes(c) && !desktopLayout.hidden.includes(c)
  const phoneCard: Record<OverviewCard, React.ReactNode> = {
    balance: <><MonthSwipe>{heroSection}</MonthSwipe>{monthCloseStrip}</>,
    budget: budgetCard,
    savings: savingsCardOf(false),
    forecast: forecastCardOf(false),
    upcoming: <>{upcomingCardOf(upcomingAll.slice(0, 3))}{subscriptionHints}</>,
    categories: mobileDonut,
    heatmap: mobileHeatmap,
  }
  const desktopCard: Record<OverviewCard, React.ReactNode> = {
    ...phoneCard,
    balance: <>{heroSection}{monthCloseStrip}{subscriptionHints}</>,
    upcoming: upcomingCardOf(upcomingWide.slice(0, paymentsShown)),
    forecast: forecastCardOf(true),
    savings: savingsCardOf(true),
    categories: pieChartCard,
    heatmap: heatmapCardOf(),
  }
  // Each column is its own stack. Where one is shorter, the chart, the calendar, the
  // budget tiles and the payments take the difference (index.css, .ov)
  const [colA, colB, colC] = desktopLayout.columns.map(cards => cards.filter(onDesktop))
  const stack = (cards: OverviewCard[]) => (
    <div className="ov-col">{cards.map(c => <div key={c} className={`ov-item ov-${c}`}>{desktopCard[c]}</div>)}</div>
  )
  const pair = [colA, colB].filter(cards => cards.length > 0)
  const wideBudget = onDesktop('budget') && <div className="ov-item ov-budget">{desktopCard.budget}</div>
  const cardNames: Record<OverviewCard, string> = {
    balance: t.dashboard.balance,
    budget: t.dashboard.budget,
    savings: t.nav.savings,
    forecast: t.dashboard.forecastTitle,
    upcoming: t.dashboard.upcomingPayments,
    categories: isWide ? t.dashboard.expensesByCategory : topSpendingTitle,
    heatmap: t.dashboard.heatmapTitle,
  }
  return (
    <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
    <PageHead top={0} side={0} summary={dashLoading || dashFailed ? undefined : formatAmount(heroBalance)} />
    <div style={{ padding: `20px calc(20px + var(--page-inset, 0px))` }} className="flex flex-col gap-4 lg:gap-0 pb-4 w-full">

      <FirstRunChecklist
        onNavigate={onNavigate}
        onOpenTemplate={budgetTemplateOffer?.onOpen}
        onSetTrackingStart={() => setShowTrackingModal(true)}
      />


      {/* Tracking date modal */}
      <CompactModal
        open={showTrackingModal} onClose={() => setShowTrackingModal(false)}
        icon={CalendarRange} iconColor="var(--aurora-cyan)" iconBg="color-mix(in srgb, var(--aurora-cyan) 14%, transparent)"
        title={t.dashboard.trackingFromTitle}
        onSubmit={handleSaveTrackingDate}
        submitDisabled={!trackingDate}
        submitting={trackingSaving}
        maxWidth={380}
      >
        <p className="dlg-text" style={{ margin: 0 }}>{t.settings.trackingStartDesc}</p>
        <DateInput value={trackingDate} onChange={setTrackingDate} />
      </CompactModal>

      {/* ════════════════════════════════════════
          MOBILE LAYOUT
      ════════════════════════════════════════ */}
      <div className="flex flex-col gap-4 lg:hidden" style={{ paddingBottom: 'var(--page-pad-bottom)' }}>
        {/* The notices keep a place when the card they follow is hidden */}
        {!phoneCards.includes('balance') && monthCloseStrip}
        {phoneCards.map(c => <Fragment key={c}>{phoneCard[c]}</Fragment>)}
        {!phoneCards.includes('upcoming') && subscriptionHints}
        <button type="button" className="top-pill arrange-open" onClick={() => setArranging(true)}>
          <SlidersHorizontal size={18} strokeWidth={1.8} aria-hidden /> {t.dashboard.arrange.title}
        </button>
      </div>

      {/* ════════════════════════════════════════
          DESKTOP LAYOUT
      ════════════════════════════════════════ */}
      <div ref={gridRef} className="ov hidden lg:flex">
        {arranging && isWide && <OverviewBoard layout={desktopLayout} available={available} names={cardNames} onChange={changeDesktopLayout} onClose={closeArranger} />}
        {/* The notices keep a place when the card they follow is hidden */}
        {!onDesktop('balance') && <>{monthCloseStrip}{subscriptionHints}</>}
        <div className="ov-main">
          {(pair.length > 0 || wideBudget) && (
            <div className={colC.length > 0 ? 'ov-left' : 'ov-left is-alone'}>
              {desktopLayout.budgetTop && wideBudget}
              {pair.length > 0 && <div className={pair.length > 1 ? 'ov-pair' : 'ov-pair is-one'}>{pair.map(cards => <Fragment key={cards[0]}>{stack(cards)}</Fragment>)}</div>}
              {!desktopLayout.budgetTop && wideBudget}
            </div>
          )}
          {colC.length > 0 && stack(colC)}
        </div>
        {onDesktop('savings') && desktopCard.savings}
      </div>
      {arranging && !isWide && <OverviewArranger layout={phoneLayout} available={available} names={cardNames} onChange={changePhoneLayout} onClose={closeArranger} />}

    </div>
    </div>
  )
}
