import { useState } from 'react'
import { usePageAdd } from '../hooks/usePageAdd'
import { NameField } from '../components/NameField'
import { Repeat, Edit2, Trash2, Calendar, PiggyBank, ArrowUp } from 'lucide-react'
import { EmptyStateAction } from '../components/EmptyStateAction'

import { useSaveFeedback } from '../hooks/useSaveFeedback'
import { CompactModal } from '../components/CompactModal'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { DateInput } from '../components/DateInput'
import { CsvImportModal } from '../components/CsvImportModal'
import { GlassCard } from '../components/GlassCard'
import { HeroAmountPlaceholder, ListSkeleton, QueryError } from '../components/QueryState'
import { HeroCard, HeroFigure, HeroLedger } from '../components/HeroCard'
import { useIncomes } from '../hooks/useIncomes'
import { useFormatters } from '../hooks/useFormatters'
import { useCountUp } from '../hooks/useCountUp'
import { useTranslation, getLocalizedMonthNames } from '../i18n'
import { dayHeaderParts, signFor } from '../utils/format'
import { pluralCount } from '../utils/plural'
import { DayHeader, DenseCard, DenseRow } from '../components/DenseList'
import type { Translations } from '../i18n'
import { todayISO } from '../utils/format'
import { dateForRecurringToggle, defaultEntryDate } from '../utils/entryDefaults'
import { ValidFromHint } from '../components/ValidFromHint'
import { useUndoableDelete } from '../hooks/useUndoableDelete'
import { useQuery } from '@tanstack/react-query'
import { getMonthlySeries } from '../api/transactions'
import { monthsUpTo, yearTotals } from '../utils/annual'
import type { Income } from '../types'
import { useOffline } from '../hooks/useOfflineQueue'
import { PendingBadge } from '../components/OfflineStatus'
import { rowActions } from '../utils/queuedRows'
import { showToast as notify } from '../lib/toastStore'
import { SwipeableRow } from '../components/SwipeableRow'
import { AmountEntry } from '../components/AmountEntry'
import { decimalSeparator, formatAmountInput, parseAmountInput } from '../utils/amountInput'
import { useRowOwner } from '../hooks/useRowOwner'
import { MemberAvatar } from '../components/MemberAvatar'


interface IncomePageProps {
  month: number
  year: number
  /** Moje / Rodinné from the top bar: the family view lists every member's rows (others read-only). */
  scope?: 'personal' | 'family'
}

interface FormState {
  amount: string
  label: string
  date: string
  recurring: boolean
}

const makeEmpty = (month: number, year: number): FormState => ({
  amount: '',
  label: '',
  date: defaultEntryDate(month, year),
  recurring: false,
})

interface FormBodyProps {
  form: FormState
  setForm: React.Dispatch<React.SetStateAction<FormState>>
  t: Translations
  /** Adding (not editing): the recurring toggle moves the date and shows "Platí od". */
  adding?: { month: number; year: number }
}

function FormBody({ form, setForm, t, adding }: FormBodyProps) {
  return (
    <>
      <AmountEntry value={form.amount} onValueChange={v => setForm(f => ({ ...f, amount: v }))} />
      <NameField label={t.income.nameLabel} placeholder={t.income.descriptionPlaceholder} value={form.label} onChange={label => setForm(f => ({ ...f, label }))} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <DateInput compact value={form.date} onChange={date => setForm(f => ({ ...f, date }))} />
        <button
          type="button"
          aria-pressed={form.recurring}
          onClick={() => setForm(f => {
            const recurring = !f.recurring
            const date = adding ? dateForRecurringToggle(f.date, recurring, adding.month, adding.year) : f.date
            return { ...f, recurring, date }
          })}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            background: form.recurring ? 'linear-gradient(135deg,#34D399,#22D3EE)' : 'var(--aurora-glass)',
            border: form.recurring ? '1px solid transparent' : '1px solid transparent',
            borderRadius: 12, padding: '8px 11px',
            fontSize: 12, color: form.recurring ? '#fff' : 'var(--aurora-hi)', fontWeight: 600,
            fontFamily: "'Manrope', sans-serif", cursor: 'pointer', flexShrink: 0,
          }}
        >
          <Repeat size={12} /> {t.income.recurringToggle}
        </button>
      </div>
      {adding && form.recurring && <ValidFromHint date={form.date} />}
    </>
  )
}


export function IncomePage({ month, year, scope = 'personal' }: IncomePageProps) {
  const { incomes, isLoading: listLoading, isError: listError, refetch: listRetry, addIncome, updateIncome, deleteIncome, changeIncomePrice, endIncome } = useIncomes(month, year, scope)
  const { isMine, ownerOf } = useRowOwner(scope)
  const listFailed = listError && incomes.length === 0
  const { formatAmount, formatAmountParts, formatLongDate } = useFormatters()
  const { t, locale } = useTranslation()
  const offline = useOffline()
  const feedback = useSaveFeedback()
  const [sheetOpen, setSheetOpen] = useState(false)
  const [editing, setEditing] = useState<Income | null>(null)
  const [form, setForm] = useState<FormState>(() => makeEmpty(month, year))
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [csvOpen, setCsvOpen] = useState(false)
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null)
  // Editing a recurring income: a changed amount is a price change from `priceFrom`
  // (YYYY-MM) unless ticked as a correction of a typo
  const nowYM = todayISO().substring(0, 7)
  const [priceFrom, setPriceFrom] = useState(nowYM)
  const [isCorrection, setIsCorrection] = useState(false)
  const [endOpen, setEndOpen] = useState(false)
  const [endMonth, setEndMonth] = useState(nowYM)

  // Same source and rules as the Annual page (tracking start respected, future
  // months left out), so the two yearly figures always agree. Shares its cache.
  const { data: yearSeries } = useQuery({
    queryKey: ['monthlySeries', `${year}-01`, `${year}-12`, scope, 'categories'],
    queryFn: () => getMonthlySeries(`${year}-01`, `${year}-12`, scope, 'categories'),
  })
  const yearlyIncome = yearTotals(monthsUpTo(yearSeries?.months ?? [], todayISO().substring(0, 7))).income

  const openAdd = () => { setEditing(null); setIsCorrection(false); setEndOpen(false); setForm(makeEmpty(month, year)); setSheetOpen(true) }
  // The bottom nav's "+" opens this page's own form (it replaced the floating button)
  usePageAdd(() => { if (!sheetOpen) openAdd() })
  const openEdit = (income: Income) => {
    if (!isMine(income.created_by)) return
    if (!rowActions(income, offline, isMine(income.created_by)).canEdit) { if (offline) notify(t.offline.editOffline); return }
    setEditing(income)
    setPriceFrom(nowYM); setIsCorrection(false); setEndOpen(false); setEndMonth(nowYM)
    setForm({ amount: formatAmountInput(income.amount, decimalSeparator(locale)), label: income.label, date: income.date, recurring: income.recurring })
    setSheetOpen(true)
  }

  const handleSave = async () => {
    const amount = (parseAmountInput(form.amount) ?? NaN)
    if (!form.label.trim() || isNaN(amount) || amount <= 0) return
    try {
      if (editing?.id) {
        const priceChange = editing.recurring && form.recurring && !isCorrection && amount !== editing.amount
        await updateIncome(editing.id, { amount: priceChange ? undefined : amount, label: form.label, date: form.date, recurring: form.recurring })
        if (priceChange) await changeIncomePrice(editing.id, amount, priceFrom)
        setSheetOpen(false)
        feedback.saved()
      } else {
        const id = await addIncome({ amount, label: form.label, date: form.date, recurring: form.recurring })
        setSheetOpen(false)
        // Deleting a recurring income removes its whole series (matched by
        // name), so undo is offered only for one-off incomes.
        feedback.saved(form.recurring ? undefined : () => deleteIncome(id))
      }
    } catch (err) {
      feedback.failed(err)
    }
  }

  // One-time income: delayed delete with "Späť". A recurring one is a whole
  // series on the server, so it keeps the explicit confirmation instead.
  const undoableDelete = useUndoableDelete()
  const requestDelete = (income: Income) => {
    if (!income.id) return
    if (income.recurring) { setConfirmId(income.id); return }
    setOpenSwipeId(null)
    const id = income.id
    undoableDelete(id, () => deleteIncome(id))
  }

  const handleDelete = async () => {
    if (confirmId !== null) { await deleteIncome(confirmId); setConfirmId(null) }
  }

  const sorted = [...incomes]
    .sort((a, b) => b.date.localeCompare(a.date))
  const totalAmount = sorted.reduce((s, i) => s + i.amount, 0)
  const recurringIncomes = sorted.filter(i => i.recurring)
  // Latest income already received (an expected recurring one later this month does not count)
  const lastReceived = sorted.find(i => i.date <= todayISO())?.date



  const recurringTotal = recurringIncomes.reduce((s, i) => s + i.amount, 0)
  const oneTimeTotal = totalAmount - recurringTotal
  const monthNames = getLocalizedMonthNames(locale)
  const rawMonthName = monthNames[month - 1] ?? ''
  const MONTH_NAME = rawMonthName.charAt(0).toLocaleUpperCase(locale) + rawMonthName.slice(1)

  const animatedTotal = useCountUp(totalAmount, 800)

  const dayGroups = sorted.reduce<Array<{ date: string; dayNum: number; weekday: string; full: string; items: Income[]; dayTotal: number }>>((acc, income) => {
    const last = acc[acc.length - 1]
    if (last?.date === income.date) {
      last.items.push(income)
      last.dayTotal += income.amount
    } else {
      acc.push({ date: income.date, ...dayHeaderParts(income.date, locale), items: [income], dayTotal: income.amount })
    }
    return acc
  }, [])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>

      {/* Content row */}
      <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden' }}>

        {/* Main content */}
        <div style={{ flex: 1, minWidth: 0, overflowY: 'auto', padding: `20px calc(20px + var(--page-inset, 0px))`, display: 'flex', flexDirection: 'column', gap: 16 }}>

          {/* Hero wallet card */}
          <HeroCard variant="income" compact>
            <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-hi)', fontWeight: 600, marginBottom: 6 }}>
              {t.income.title} · {MONTH_NAME} {year}
            </div>
            <div className="hero-split dt-only">
            {listLoading || listFailed ? <HeroAmountPlaceholder error={listFailed} /> : (
            <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap' as const }}>
              <span style={{
                fontFamily: "'Outfit', sans-serif", fontWeight: 800, fontSize: 'clamp(34px, 9vw, 44px)', lineHeight: 1,
                background: 'linear-gradient(120deg, var(--aurora-hi), var(--aurora-emerald))',
                WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent',
              }}>
                {signFor(animatedTotal, '+')}{formatAmountParts(animatedTotal).main}
              </span>
              <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 22, fontWeight: 700, color: 'var(--aurora-hi)' }}>
                {formatAmountParts(animatedTotal).rest}
              </span>
            </div>
            )}
            <div className="hero-stats" style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <div style={{ background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 16, padding: '8px 12px', flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-hi)', fontWeight: 600, marginBottom: 4 }}>{t.income.recurringLabel}</div>
                <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 700, color: 'var(--aurora-hi)' }}>{formatAmount(recurringTotal)}</div>
              </div>
              <div style={{ background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 16, padding: '8px 12px', flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-hi)', fontWeight: 600, marginBottom: 4 }}>{t.income.oneTimeLabel}</div>
                <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 700, color: 'var(--aurora-hi)' }}>{formatAmount(oneTimeTotal)}</div>
              </div>
              {/* The year's income as a third tile; a short label ("Rok 2026") so it fits a phone tile */}
              <div title={`${t.income.yearlyIncomeDesc} ${year}`} style={{ background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 16, padding: '8px 12px', flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-hi)', fontWeight: 600, marginBottom: 4, whiteSpace: 'nowrap' }}>{t.income.yearlyIncomeTitle.replace('{year}', String(year))}</div>
                <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 700, color: 'var(--aurora-emerald)' }}>{formatAmount(yearlyIncome)}</div>
              </div>
            </div>
            </div>
            {/* Phone (HM): the bar splits the month into recurring and one-off income */}
            {listLoading || listFailed ? <div className="mb-only"><HeroAmountPlaceholder error={listFailed} /></div> : (
              <HeroLedger
                figure={<HeroFigure main={`${signFor(animatedTotal, '+')}${formatAmountParts(animatedTotal).main}`} rest={formatAmountParts(animatedTotal).rest} />}
                sub={sorted.length > 0 ? <>
                  {pluralCount(sorted.length, t.common.txCount, locale)}
                  {lastReceived ? ` · ${t.income.heroLast.replace('{date}', formatLongDate(lastReceived, { day: 'numeric', month: 'long' }))}` : ''}
                </> : undefined}
                segments={[
                  { value: recurringTotal, color: 'var(--aurora-cyan)' },
                  { value: oneTimeTotal, color: 'var(--aurora-emerald)' },
                ]}
                cells={[
                  { key: 'rec', label: t.income.recurringLabel, value: formatAmount(recurringTotal), dot: 'var(--aurora-cyan)' },
                  { key: 'one', label: t.income.oneTimeLabel, value: formatAmount(oneTimeTotal), dot: 'var(--aurora-emerald)' },
                  { key: 'year', label: t.income.yearlyIncomeTitle.replace('{year}', String(year)), value: formatAmount(yearlyIncome) },
                ]}
              />
            )}
          </HeroCard>

          {/* List / empty state */}
          {listLoading ? <ListSkeleton /> : listFailed ? <QueryError onRetry={listRetry} /> : sorted.length === 0 ? (
            <GlassCard radius={18}>
              <div className="empty-state">
                <PiggyBank size={40} color="var(--aurora-faint)" style={{ marginBottom: 4 }} />
                <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 16, fontWeight: 700, color: 'var(--aurora-hi)', margin: 0 }}>{t.income.noIncome}</p>
                <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', margin: 0 }}>{t.income.noIncomeSubtitle}</p>
                <EmptyStateAction label={t.firstRun.emptyIncome} onClick={openAdd} />
              </div>
            </GlassCard>
          ) : (
            <>
              {/* Mobile: day-grouped GlassCard rows */}
              <div className="lg:hidden" onClick={() => setOpenSwipeId(null)}>
                {dayGroups.map(({ date, dayNum, weekday, full, items, dayTotal }) => (
                  <div key={date} style={{ marginBottom: 16 }}>
                    <DayHeader dayNum={dayNum} weekday={weekday} full={full} summary={`${pluralCount(items.length, t.common.txCount, locale)} · +${formatAmount(dayTotal)}`} />
                    <DenseCard>
                      {items.map(income => (
                        <SwipeableRow key={income.id} radius={0} disabled={!rowActions(income, offline, isMine(income.created_by)).canDelete} onDelete={() => requestDelete(income)} isOpen={openSwipeId === income.id} onOpen={() => setOpenSwipeId(income.id!)}>
                          <DenseRow onClick={() => openEdit(income)}>
                            <div style={{ width: 38, height: 38, borderRadius: 12, background: 'rgba(52,211,153,0.14)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                              {income.recurring ? <Repeat size={17} color="var(--aurora-emerald)" /> : <Calendar size={17} color="var(--aurora-emerald)" />}
                            </div>
                            <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{income.label}</span>
                              {income.recurring && <Repeat size={11} color="var(--aurora-faint)" aria-label={t.income.recurringBadge} style={{ flexShrink: 0 }} />}
                              {income.recurring && income.date > todayISO() && (
                                // Counts in the balance from its payday on (like a fixed expense on its due day)
                                <span style={{ fontSize: 12, fontWeight: 700, padding: '2px 7px', borderRadius: 99, background: 'color-mix(in srgb, var(--aurora-amber) 15%, transparent)', color: 'var(--aurora-amber)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                                  {t.income.expectedBadge}
                                </span>
                              )}
                              <PendingBadge state={income.pending} />
                            </div>
                            <span style={{ fontFamily: "'Outfit', sans-serif", fontWeight: 700, fontSize: 15, color: 'var(--aurora-emerald)', flexShrink: 0 }}>+{formatAmount(income.amount)}</span>
                            {ownerOf(income.created_by) && <span title={ownerOf(income.created_by)!.name} style={{ display: 'flex', flexShrink: 0 }}><MemberAvatar userId={ownerOf(income.created_by)!.id} userName={ownerOf(income.created_by)!.name} size={22} avatarUrl={ownerOf(income.created_by)!.avatar_url} /></span>}
                          </DenseRow>
                        </SwipeableRow>
                      ))}
                    </DenseCard>
                  </div>
                ))}
              </div>

              {/* Desktop: day-grouped GlassCard rows */}
              <div className="hidden lg:block">
                {dayGroups.map(({ date, dayNum, weekday, full, items, dayTotal }) => (
                  <div key={date} style={{ marginBottom: 20 }}>
                    <DayHeader dayNum={dayNum} weekday={weekday} full={full} summary={`${pluralCount(items.length, t.common.txCount, locale)} · +${formatAmount(dayTotal)}`} />
                    <DenseCard>
                      {items.map(income => (
                        <DenseRow className="expense-row" key={income.id} onClick={() => openEdit(income)}>
                            <div style={{ width: 38, height: 38, borderRadius: 12, background: 'rgba(52,211,153,0.14)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                              {income.recurring ? <Repeat size={17} color="var(--aurora-emerald)" /> : <Calendar size={17} color="var(--aurora-emerald)" />}
                            </div>
                            <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{income.label}</span>
                              {income.recurring && <Repeat size={11} color="var(--aurora-faint)" aria-label={t.income.recurringBadge} style={{ flexShrink: 0 }} />}
                              {income.recurring && income.date > todayISO() && (
                                // Counts in the balance from its payday on (like a fixed expense on its due day)
                                <span style={{ fontSize: 12, fontWeight: 700, padding: '2px 7px', borderRadius: 99, background: 'color-mix(in srgb, var(--aurora-amber) 15%, transparent)', color: 'var(--aurora-amber)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                                  {t.income.expectedBadge}
                                </span>
                              )}
                              <PendingBadge state={income.pending} />
                            </div>
                          <div className="row-end" style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }} onClick={e => e.stopPropagation()}>
                            {ownerOf(income.created_by) && <span title={ownerOf(income.created_by)!.name} style={{ display: 'flex' }}><MemberAvatar userId={ownerOf(income.created_by)!.id} userName={ownerOf(income.created_by)!.name} size={22} avatarUrl={ownerOf(income.created_by)!.avatar_url} /></span>}
                            <span className="row-amount" style={{ fontFamily: "'Outfit', sans-serif", fontWeight: 700, fontSize: 15, color: 'var(--aurora-emerald)' }}>+{formatAmount(income.amount)}</span>
                            {isMine(income.created_by) && <span className="expense-actions" style={{ display: 'inline-flex', gap: 4 }}>
                            <button onClick={() => openEdit(income)} disabled={!rowActions(income, offline, isMine(income.created_by)).canEdit} className="btn-icon" aria-label={t.common.edit} title={t.common.edit} style={{ color: 'var(--aurora-faint)' }}><Edit2 size={13} /></button>
                            <button onClick={() => requestDelete(income)} disabled={!rowActions(income, offline, isMine(income.created_by)).canDelete} className="btn-icon" aria-label={t.common.delete} title={t.common.delete} style={{ color: 'var(--aurora-faint)' }}><Trash2 size={13} /></button>
                            </span>}
                          </div>
                        </DenseRow>
                      ))}
                    </DenseCard>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* The year's total is in the hero; the "Rok" card under the list repeated it (RK, 2026-12-09) */}
          <div style={{ paddingBottom: 'var(--page-pad-bottom)' }} />
        </div>

      </div>


      <CsvImportModal open={csvOpen} onClose={() => setCsvOpen(false)} filterType="income" />

      <CompactModal
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        icon={ArrowUp} iconColor="#34D399" iconBg="rgba(52,211,153,.16)"
        title={editing ? t.income.editTitle : t.income.addTitle}
        submitLabel={editing ? t.common.saveChanges : t.fab.saveIncome}
        onSubmit={handleSave}
        autoFocusAmount={!editing}
        onDelete={editing?.id ? () => { const inc = editing; setSheetOpen(false); requestDelete(inc) } : undefined}
        submitDisabled={!form.label.trim() || !form.amount}
        submitHint={!form.amount ? t.common.needAmount : t.common.needName}
        onImportCsv={editing ? undefined : () => { setSheetOpen(false); setTimeout(() => setCsvOpen(true), 150) }}
      >
        <FormBody form={form} setForm={setForm} t={t} adding={editing ? undefined : { month, year }} />
        {editing?.recurring && (() => {
          const newAmount = (parseAmountInput(form.amount) ?? NaN)
          const priceChanged = Number.isFinite(newAmount) && newAmount > 0 && newAmount !== editing.amount
          const box: React.CSSProperties = { background: 'var(--aurora-glass)', border: '1px solid var(--aurora-gline)', borderRadius: 14, padding: '10px 14px' }
          const small: React.CSSProperties = { fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', margin: 0, lineHeight: 1.5 }
          const monthInput: React.CSSProperties = { background: 'var(--aurora-panel)', border: '1px solid var(--aurora-gline)', borderRadius: 10, padding: '6px 10px', color: 'var(--aurora-hi)', fontFamily: "'Manrope', sans-serif", fontSize: 13 }
          const endedLabel = editing.endedOn ? `${editing.endedOn.slice(5, 7)}/${editing.endedOn.slice(0, 4)}` : ''
          return (
            <>
              {priceChanged && (
                <div style={box}>
                  {isCorrection ? (
                    <p style={small}>{t.expenses.fixed.correctionHint}</p>
                  ) : (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <span style={{ ...small, color: 'var(--aurora-lo)', fontWeight: 600 }}>{t.expenses.fixed.priceFrom}</span>
                        <input type="month" value={priceFrom} onChange={e => e.target.value && setPriceFrom(e.target.value)} style={monthInput} />
                      </div>
                      <p style={{ ...small, marginTop: 6 }}>{t.expenses.fixed.priceFromHint.replace('{amount}', formatAmount(editing.amount))}</p>
                    </>
                  )}
                  <label style={{ ...small, display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, cursor: 'pointer' }}>
                    <input type="checkbox" checked={isCorrection} onChange={e => setIsCorrection(e.target.checked)} />
                    {t.expenses.fixed.correctionLabel}
                  </label>
                </div>
              )}
              {editing.endedOn ? (
                <div style={box}>
                  <p style={small}>{t.expenses.fixed.endedBadge.replace('{month}', endedLabel)}</p>
                  <button type="button" onClick={async () => { await endIncome(editing.id!, null); setSheetOpen(false) }} style={{ marginTop: 8, padding: '7px 14px', borderRadius: 10, border: '1px solid var(--aurora-violet)', background: 'transparent', color: 'var(--aurora-violet-text)', cursor: 'pointer', fontFamily: "'Manrope', sans-serif", fontSize: 12.5, fontWeight: 600 }}>
                    {t.expenses.fixed.restore}
                  </button>
                </div>
              ) : endOpen ? (
                <div style={box}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <span style={{ ...small, color: 'var(--aurora-lo)', fontWeight: 600 }}>{t.expenses.fixed.endLastMonth}</span>
                    <input type="month" value={endMonth} onChange={e => e.target.value && setEndMonth(e.target.value)} style={monthInput} />
                  </div>
                  <p style={{ ...small, marginTop: 6 }}>{t.expenses.fixed.endHint}</p>
                  <button type="button" onClick={async () => { await endIncome(editing.id!, endMonth); setSheetOpen(false) }} style={{ marginTop: 8, padding: '7px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#FBBF24,#f59e0b)', color: '#fff', cursor: 'pointer', fontFamily: "'Manrope', sans-serif", fontSize: 12.5, fontWeight: 700 }}>
                    {t.expenses.fixed.endConfirm}
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => setEndOpen(true)} style={{ alignSelf: 'flex-start', padding: '8px 12px', borderRadius: 12, background: 'var(--aurora-glass)', color: 'var(--aurora-lo)', border: '1px solid transparent', cursor: 'pointer', fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 600 }}>
                  {t.expenses.fixed.endTitle}
                </button>
              )}
            </>
          )
        })()}
      </CompactModal>

      <ConfirmDialog
        open={confirmId !== null}
        message={t.income.deleteConfirm}
        onConfirm={handleDelete}
        onCancel={() => { setConfirmId(null); setOpenSwipeId(null) }}
      />
    </div>
  )
}
