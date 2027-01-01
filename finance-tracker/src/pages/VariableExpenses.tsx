import React, { useState, useMemo, useCallback, useDeferredValue, useEffect, useRef } from 'react'
import { usePageAdd } from '../hooks/usePageAdd'
import { AddedSoFar, ExpenseFields, type AddedExpense } from '../components/ExpenseFields'
import { emptyExpense, missingHint, missingIn, nextExpense, toExpense, type ExpenseForm } from '../utils/expenseForm'
import { EmptyStateAction } from '../components/EmptyStateAction'
import { Edit2, Trash2, Receipt, ArrowDown, Tag } from 'lucide-react'

import { useInstantSave } from '../hooks/useInstantSave'
import { useSaveFeedback } from '../hooks/useSaveFeedback'
import { CompactModal } from '../components/CompactModal'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { BulkBar } from '../components/BulkBar'
import { bulkSetTransactionCategory, bulkDeleteTransactions } from '../api/transactions'
import { useQueryClient } from '@tanstack/react-query'
import { CsvImportModal } from '../components/CsvImportModal'
import { GlassCard } from '../components/GlassCard'
import { HeroAmountPlaceholder, ListSkeleton, QueryError } from '../components/QueryState'
import { HeroCard, HeroFigure, HeroLedger, type LedgerCell, type LedgerSegment } from '../components/HeroCard'
import { useVariableExpenses } from '../hooks/useVariableExpenses'
import { useFixedExpenses } from '../hooks/useFixedExpenses'
import { useCategories } from '../hooks/useCategories'
import { BudgetOverviewCard } from '../components/BudgetOverviewCard'
import type { BudgetOverviewItem } from '../components/BudgetOverviewCard'
import { budgetLevel, compareBudget, limitIsFixedOnly, isPastLimit } from '../utils/budgetLevel'
import { MonthPaceCard } from '../components/MonthPaceCard'
import { useBudgetStatus } from '../hooks/useBudgetStatus'
import { useFormatters } from '../hooks/useFormatters'
import { CountUp } from '../components/CountUp'
import { PageHead } from '../components/PageHead'
import { MonthSwipe } from '../components/MonthSwipe'
import { useIsDesktop } from '../hooks/useIsDesktop'
import { useTranslation, getLocalizedMonthNames } from '../i18n'
import { dayHeaderParts } from '../utils/format'
import { pluralCount, pluralText } from '../utils/plural'
import { DayCard, DenseRow } from '../components/DenseList'
import { useUndoableDelete } from '../hooks/useUndoableDelete'
import type { VariableExpense } from '../types'
import { useOffline } from '../hooks/useOfflineQueue'
import { PendingBadge } from '../components/OfflineStatus'
import { rowActions } from '../utils/queuedRows'
import { showToast as notify } from '../lib/toastStore'
import { SwipeableRow } from '../components/SwipeableRow'
import { CATEGORY_ICON_MAP } from '../utils/categoryIcons'
import { decimalSeparator, formatAmountInput } from '../utils/amountInput'
import { useSharedBudgets } from '../hooks/useSharedBudgets'
import { useTransfers } from '../hooks/useTransfers'
import { TransferIcon } from '../components/Transfer'
import { ownCategory } from '../utils/ownCategory'
import { useRowOwner } from '../hooks/useRowOwner'
import { MemberAvatar } from '../components/MemberAvatar'
import { chipColors } from '../utils/chip'

interface VariableExpensesPageProps {
  month: number
  year: number
  showToast: (msg: string) => void
  /** Moje / Rodinné from the top bar: the family view lists every member's rows (others read-only). */
  scope?: 'personal' | 'family'
}

const pillStyle = (active: boolean): React.CSSProperties => ({
  display: 'inline-flex', alignItems: 'center', gap: 6,
  padding: '8px 14px', borderRadius: 14, fontSize: 13,
  fontWeight: 600, cursor: 'pointer',
  ...chipColors(active),
  fontFamily: "'Manrope', sans-serif", transition: 'all 0.15s', whiteSpace: 'nowrap',
  flexShrink: 0,
})


// Opens the Kategórie page and highlights that category there
function openCategory(id: string) {
  try { sessionStorage.setItem('finvu_focus_category', id) } catch { /* private mode */ }
  window.location.hash = 'categories'
}
export function VariableExpensesPage({ month, year, showToast, scope = 'personal' }: VariableExpensesPageProps) {
  const { variableExpenses, transfers, isLoading: listLoading, isError: listError, refetch: listRetry, addVariableExpense, addVariableExpenseNow, updateVariableExpense, deleteVariableExpense } =
    useVariableExpenses(month, year, scope)
  const listFailed = listError && variableExpenses.length === 0
  const { fixedExpenses } = useFixedExpenses(month, year, scope)
  const { categories, addCategory } = useCategories()
  const budgetStatuses = useBudgetStatus({ categories, variableExpenses, fixedExpenses, month, year, family: scope === 'family' })
  // A shared category's limit is common: its state comes from the whole family's
  // spend also in the personal view (the user's own number stays the main one)
  const { sharedBudgetOf } = useSharedBudgets(categories, month, year)
  const { transferNote } = useTransfers()
  const { isMine, ownerOf } = useRowOwner(scope)
  const { formatAmount, formatAmountParts, formatPercent } = useFormatters()
  const { t, locale } = useTranslation()
  const offline = useOffline()
  const isDesktop = useIsDesktop()
  const feedback = useSaveFeedback()
  const saveInstantly = useInstantSave()

  const [sheetOpen, setSheetOpen] = useState(false)
  const sheetOpenRef = useRef(sheetOpen)
  useEffect(() => { sheetOpenRef.current = sheetOpen }, [sheetOpen])
  const [editing, setEditing] = useState<VariableExpense | null>(null)
  const [form, setForm] = useState<ExpenseForm>(() => emptyExpense(month, year))
  // "Uložiť a pokračovať": what this open form has saved so far
  const [added, setAdded] = useState<AddedExpense[]>([])
  const [round, setRound] = useState(0)
  const [csvOpen, setCsvOpen] = useState(false)
  const [activeCategory, setActiveCategory] = useState<string | null>(null)
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null)
  // Bulk edit: in selection mode a tap on a row toggles it instead of opening the editor
  const qc = useQueryClient()
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkCatOpen, setBulkCatOpen] = useState(false)
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)

  const exitSelectMode = () => { setSelectMode(false); setSelectedIds(new Set()); setOpenSwipeId(null) }
  // Phone: a long press on one of my rows starts selecting with that row marked
  const startSelectWith = (e: VariableExpense) => {
    if (!isMine(e.created_by) || e.pending || selectMode) return
    setOpenSwipeId(null)
    setSelectMode(true)
    setSelectedIds(new Set([e.id!]))
  }
  const selectButton = (
    <button type="button" className="hit-44" onClick={() => setSelectMode(true)} style={{ padding: 0, background: 'transparent', border: 'none', cursor: 'pointer', fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 700, color: 'var(--aurora-violet-text)', whiteSpace: 'nowrap' }}>
      {t.expenses.variable.selectShort}
    </button>
  )
  const rowClick = (e: VariableExpense) => {
    // Another member's row (family view) is read-only
    if (!isMine(e.created_by)) return
    if (!selectMode) { openEdit(e); return }
    if (e.pending) return
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(e.id!)) next.delete(e.id!); else next.add(e.id!)
      return next
    })
  }
  const refreshAfterBulk = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['variableExpenses'] }),
    qc.invalidateQueries({ queryKey: ['summaryCards'] }),
    qc.invalidateQueries({ queryKey: ['dashboardChart'] }),
    qc.invalidateQueries({ queryKey: ['monthlySeries'] }),
  ])
  const applyBulkCategory = async (categoryId: string) => {
    setBulkBusy(true)
    try {
      const { updated } = await bulkSetTransactionCategory([...selectedIds], categoryId)
      await refreshAfterBulk()
      setBulkCatOpen(false)
      exitSelectMode()
      showToast(t.expenses.variable.bulkCategoryDone.replace('{n}', String(updated)))
    } catch {
      showToast?.(t.expenses.variable.bulkError)
    } finally {
      setBulkBusy(false)
    }
  }
  const deleteSelected = async () => {
    setBulkBusy(true)
    try {
      const { deleted } = await bulkDeleteTransactions([...selectedIds])
      await refreshAfterBulk()
      setBulkDeleteOpen(false)
      exitSelectMode()
      showToast(t.expenses.variable.bulkDeleteDone.replace('{n}', String(deleted)))
    } catch {
      showToast?.(t.expenses.variable.bulkError)
    } finally {
      setBulkBusy(false)
    }
  }

  const categoriesMap = useMemo(() => new Map(categories.map(c => [c.id, c])), [categories])
  const catOf = (e: VariableExpense) => ownCategory(categories, e)
  const budgetItems: BudgetOverviewItem[] = budgetStatuses.map(b => {
    const shared = sharedBudgetOf(b.categoryId)
    return { ...b, percentage: shared?.percentage ?? b.percentage, shared }
  })
  const getBudgetForCat = (catId: string) => budgetStatuses.find(b => b.categoryId === catId)

  const formBudget = form.categoryId ? getBudgetForCat(form.categoryId) : undefined

  const openAdd = () => {
    setEditing(null)
    setForm(emptyExpense(month, year))
    setAdded([])
    setRound(0)
    setSheetOpen(true)
  }
  // The bottom nav's "+" opens this page's own form (it replaced the floating button)
  usePageAdd(() => { if (!sheetOpen && !selectMode) openAdd() })

  const openEdit = (e: VariableExpense) => {
    if (!rowActions(e, offline, isMine(e.created_by)).canEdit) { if (offline) notify(t.offline.editOffline); return }
    setEditing(e)
    setForm({ amount: formatAmountInput(e.amount, decimalSeparator(locale)), categoryId: String(e.categoryId), note: e.note, date: e.date, tagId: e.tagId ?? '', transfer: !!e.transfer, newCategory: null })
    setAdded([])
    setRound(0)
    setSheetOpen(true)
  }

  // Single delete = delayed delete with a 5 s "Späť" (lib/pendingDelete), no confirm.
  const undoableDelete = useUndoableDelete()
  const removeWithUndo = (id: string) => {
    setOpenSwipeId(null)
    undoableDelete(id, () => deleteVariableExpense(id))
  }

  // Second line of a row: category (when the note is the title) and tag
  const metaLine = (e: VariableExpense, subtitle: string) => (subtitle || e.tagName) ? (
    <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', marginTop: 2, minWidth: 0 }}>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[subtitle, e.tagName ? `#${e.tagName}` : ''].filter(Boolean).join(' · ')}</span>
    </div>
  ) : null

  const handleSave = async (more = false) => {
    if (missingIn(form)) return
    try {
      let catId = form.transfer ? '' : form.categoryId
      if (!form.transfer && form.newCategory !== null) {
        catId = await addCategory({ name: form.newCategory.trim(), color: '#9D84D4', icon: '📦', type: 'expense' })
        // If the expense itself fails, a retry must not create the category again.
        setForm(f => ({ ...f, categoryId: catId, newCategory: null }))
      }
      const expense = toExpense(form, catId)
      const own = catId ? getBudgetForCat(catId) : undefined
      const bs = own && { ...own, ...sharedBudgetOf(catId) }
      if (bs) {
        // Editing: the row's old amount is already in `spent` when it stays in this category
        const already = editing && String(editing.categoryId) === String(catId) ? editing.amount : 0
        const newSpent = bs.spent - already + expense.amount
        const newPct = (newSpent / bs.limit) * 100
        if (isPastLimit(newSpent, bs.limit) && !isPastLimit(bs.spent, bs.limit)) showToast(t.expenses.variable.toastLimitExceeded.replace('{name}', bs.categoryName).replace('{amount}', formatAmount(newSpent - bs.limit)))
        else if (newPct >= 90 && bs.percentage < 90) showToast(t.expenses.variable.toastLimitWarning.replace('{name}', bs.categoryName))
      }

      if (editing?.id) {
        await updateVariableExpense(editing.id, expense)
        setSheetOpen(false)
        feedback.saved()
        return
      }
      const created = addVariableExpenseNow(expense)
      const id = created ? created.id : await addVariableExpense(expense)
      if (more) {
        setAdded(list => [...list, { key: id, label: expense.note.trim() || categoriesMap.get(catId)?.name || form.newCategory?.trim() || '', amount: expense.amount }])
        setForm(nextExpense(form)); setRound(n => n + 1)
      } else {
        setSheetOpen(false)
      }
      const remove = async (savedId: string) => {
        setAdded(list => list.filter(a => a.key !== id))
        await deleteVariableExpense(savedId)
      }
      if (!created) { if (!more) feedback.saved(() => remove(id)); return }
      created.done.catch(() => setAdded(list => list.filter(a => a.key !== id)))
      saveInstantly(created, {
        remove, quiet: more,
        reopen: () => {
          if (sheetOpenRef.current) return false
          setEditing(null); setAdded([]); setForm({ ...form, categoryId: catId, newCategory: null }); setSheetOpen(true)
          return true
        },
      })
    } catch (err) {
      feedback.failed(err)
    }
  }

  const monthNameRaw = getLocalizedMonthNames(locale)[month - 1] ?? ''
  const MONTH_NAME_VAR = monthNameRaw.charAt(0).toUpperCase() + monthNameRaw.slice(1)

  // Category chips match by name too: in the family view another member's row
  // carries the id of their own copy of the category
  const nameKey = (n?: string | null) => (n ?? '').trim().toLowerCase()
  const inCategory = useCallback((e: VariableExpense, catId: string) =>
    e.categoryId === catId || (!!e.categoryName && nameKey(e.categoryName) === nameKey(categoriesMap.get(catId)?.name)),
  [categoriesMap])
  const filteredTotal = useMemo(() =>
    (activeCategory
      ? variableExpenses.filter(e => inCategory(e, activeCategory))
      : variableExpenses
    ).reduce((sum, e) => sum + e.amount, 0)
  , [variableExpenses, activeCategory, inCategory])
  const inPill = useCallback((e: VariableExpense) => !activeCategory || inCategory(e, activeCategory), [activeCategory, inCategory])
  const paceCard = (chartHeight: number) => (
    <MonthPaceCard month={month} year={year} scope={scope} expenses={variableExpenses} loading={listLoading} match={inPill} chartHeight={chartHeight} />
  )

  const categoriesWithExpenses = useMemo(
    () => categories.filter(c => c.id && variableExpenses.some(e => inCategory(e, c.id!))),
    [categories, variableExpenses, inCategory]
  )

  const filteredSorted = useMemo(() =>
    [...(activeCategory
      ? variableExpenses.filter(e => inCategory(e, activeCategory))
      : variableExpenses
    )]
      .sort((a, b) => b.date.localeCompare(a.date))
  , [variableExpenses, activeCategory, inCategory])

  // VH (V1, phone hero): the month by category. Up to three categories each get a
  // number; from four on the two largest do and the third number sums the rest,
  // whose grey slices stay in the bar, so any number of categories fits.
  const ledger = useMemo(() => {
    const now = new Date()
    const isNow = now.getFullYear() === year && now.getMonth() + 1 === month
    const isPast = year < now.getFullYear() || (year === now.getFullYear() && month < now.getMonth() + 1)
    const days = isNow ? now.getDate() : isPast ? new Date(year, month, 0).getDate() : 0
    const daily = days > 0 ? filteredTotal / days : null
    const groups = new Map<string, { name: string; color: string; total: number }>()
    for (const e of variableExpenses) {
      const c = catOf(e)
      const key = nameKey(c?.name) || '—'
      const g = groups.get(key) ?? { name: c?.name ?? t.annual.noCategory, color: c?.color ?? 'var(--aurora-faint)', total: 0 }
      g.total += e.amount
      groups.set(key, g)
    }
    const byTotal = [...groups.entries()].sort((a, b) => b[1].total - a[1].total)
    return { daily, byTotal }
  }, [variableExpenses, filteredTotal, month, year]) // eslint-disable-line react-hooks/exhaustive-deps
  const greySlice = (i: number) => `color-mix(in srgb, var(--aurora-hi) ${i % 2 ? 26 : 16}%, transparent)`
  const categoryIdByKey = (key: string) => categories.find(c => nameKey(c.name) === key)?.id ?? null
  const ledgerParts = ((): { sub: string; segments: LedgerSegment[]; cells: LedgerCell[] } => {
    const n = filteredSorted.length
    const dailyCell: LedgerCell = { key: 'day', label: t.expenses.heroDaily, value: ledger.daily !== null ? formatAmount(ledger.daily) : '—' }
    if (activeCategory) {
      // One category picked: its share of the month, then its own numbers
      const allTotal = variableExpenses.reduce((sum, e) => sum + e.amount, 0)
      const color = categoriesMap.get(activeCategory)?.color ?? 'var(--aurora-rose)'
      return {
        sub: t.expenses.heroShare.replace('{pct}', formatPercent(allTotal > 0 ? Math.round(filteredTotal / allTotal * 100) : 0)),
        segments: [{ value: filteredTotal, color }, { value: allTotal - filteredTotal, color: greySlice(0) }],
        cells: [
          { key: 'n', label: t.expenses.statTransactions, value: String(n) },
          dailyCell,
          { key: 'max', label: t.expenses.heroLargest, value: n ? formatAmount(Math.max(...filteredSorted.map(e => e.amount))) : '—' },
        ],
      }
    }
    const sub = [pluralCount(n, t.common.txCount, locale), ...(n && ledger.daily !== null ? [t.expenses.avgPerDay.replace('{amount}', formatAmount(ledger.daily))] : [])].join(' · ')
    const list = ledger.byTotal
    if (list.length === 0) return { sub, segments: [], cells: [{ key: 'n', label: t.expenses.statTransactions, value: '0' }, dailyCell] }
    const shown = list.length <= 3 ? list : list.slice(0, 2)
    const rest = list.length <= 3 ? [] : list.slice(2)
    const pick = (key: string) => {
      const id = categoryIdByKey(key)
      return id ? () => setActiveCategory(id) : undefined
    }
    return {
      sub,
      segments: [
        ...shown.map(([, g]) => ({ value: g.total, color: g.color })),
        ...rest.map(([, g], i) => ({ value: g.total, color: greySlice(i) })),
      ],
      cells: [
        ...shown.map(([key, g]) => ({ key, label: g.name, value: formatAmount(g.total), dot: g.color, onClick: pick(key) })),
        ...(rest.length ? [{ key: 'rest', label: pluralText(rest.length, t.expenses.heroOthers, locale), value: formatAmount(rest.reduce((sum, [, g]) => sum + g.total, 0)), dot: greySlice(1) }] : []),
      ],
    }
  })()

  // The list also shows transfers between members (not under a category filter:
  // they have none); the day's count and total leave them out
  const listed = useMemo(
    () => (activeCategory ? filteredSorted : [...filteredSorted, ...transfers].sort((a, b) => b.date.localeCompare(a.date))),
    [filteredSorted, transfers, activeCategory])
  const dayGroups = useMemo(() => {
    return listed.reduce<Array<{ date: string; dayNum: number; weekday: string; full: string; items: VariableExpense[]; dayTotal: number; dayCount: number }>>((acc, e) => {
      let last = acc[acc.length - 1]
      if (last?.date !== e.date) {
        last = { date: e.date, ...dayHeaderParts(e.date, locale), items: [], dayTotal: 0, dayCount: 0 }
        acc.push(last)
      }
      last.items.push(e)
      if (!e.transfer) { last.dayTotal += e.amount; last.dayCount++ }
      return acc
    }, [])
  }, [listed, locale])
  // The page opens with the first screen of days; the rest of a long month
  // follows in a render the browser can interrupt
  const wholeList = useDeferredValue(true, false)
  const shownGroups = wholeList ? dayGroups : dayGroups.slice(0, 6)
  // One row, shared by the phone and the desktop list
  const rowMain = (e: VariableExpense) => {
    const cat = e.transfer ? null : catOf(e)
    const Icon = CATEGORY_ICON_MAP[cat?.icon ?? ''] ?? Tag
    // The day on top of the card carries the date; the row keeps just the category.
    const subtitle = e.transfer ? transferNote('expense', e.created_by) : e.note ? (cat?.name ?? '—') : ''
    return (
      <>
        {e.transfer ? <TransferIcon /> : <div className="row-icon" style={{ width: 40, height: 40, borderRadius: 13, background: (cat?.color ?? '#9D84D4') + '25', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icon size={17} color={cat?.color ?? '#9D84D4'} strokeWidth={1.8} />
        </div>}
        <div className="row-text" style={{ flex: 1, minWidth: 0 }}>
          <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}>{e.note || cat?.name || (e.transfer ? t.household.transfer : t.expenses.variable.defaultExpense)}</span>
          {metaLine(e, subtitle)}
          <PendingBadge state={e.pending} />
        </div>
      </>
    )
  }
  const rowAmount = (e: VariableExpense) => (
    <span className="row-amount" style={{ fontFamily: "'Outfit', sans-serif", fontWeight: 600, fontSize: 16, color: e.transfer ? 'var(--aurora-lo)' : 'var(--aurora-expense)', flexShrink: 0 }}>{e.transfer ? '' : '−'}{formatAmount(e.amount)}</span>
  )
  const rowOwner = (e: VariableExpense) => {
    const owner = ownerOf(e.created_by)
    return owner && <span title={owner.name} style={{ display: 'flex', flexShrink: 0 }}><MemberAvatar userId={owner.id} userName={owner.name} size={22} avatarUrl={owner.avatar_url} /></span>
  }
  const daySummary = (n: number, total: number) => (n > 1 ? `${pluralCount(n, t.common.txCount, locale)} · −${formatAmount(total)}` : undefined)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>

      <CsvImportModal open={csvOpen} onClose={() => setCsvOpen(false)} filterType="expense" />

      {/* Content row */}
      <div style={{ flex: 1, display: 'flex', alignItems: 'flex-start', minHeight: 0, overflowY: 'auto', paddingLeft: 'var(--page-inset, 0px)', paddingRight: 'var(--page-inset, 0px)' }}>

        {/* Main area — the row above is the single scroller, so the scrollbar sits at the screen edge */}
        <div style={{ flex: 1, minWidth: 0, padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>

          <PageHead gap={16} summary={listLoading || listFailed ? undefined : formatAmount(filteredTotal)} />

          {/* Hero wallet card */}
          <MonthSwipe>
          <HeroCard variant="expense" compact>
            <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-hi)', fontWeight: 600, marginBottom: 6 }}>
              {t.expenses.variable.title} · {MONTH_NAME_VAR} {year}
            </div>
            {/* Hero (VH V1, phone and desktop): sentence, the month by category in the bar, a ledger strip */}
            {listLoading || listFailed ? <div><HeroAmountPlaceholder error={listFailed} /></div> : (
              <HeroLedger
                figure={<CountUp value={filteredTotal}>{v => <HeroFigure main={formatAmountParts(v).main} rest={formatAmountParts(v).rest} />}</CountUp>}
                sub={ledgerParts.sub}
                segments={ledgerParts.segments}
                cells={ledgerParts.cells}
              />
            )}
          </HeroCard>
          </MonthSwipe>

          <div className="lg:hidden">{paceCard(110)}</div>

          {/* Category filter pills (all of them, wrapping) + "Označiť viac" on desktop; on the phone "Označiť" sits in the list's first day header */}
          {(categoriesWithExpenses.length > 0 || (!selectMode && listed.length > 0)) && (
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', flex: 1, minWidth: 0 }}>
                {categoriesWithExpenses.length > 0 && (
                  <button type="button" onClick={() => setActiveCategory(null)} style={pillStyle(activeCategory === null)}>
                    {t.expenses.variable.allCategories}
                  </button>
                )}
                {categoriesWithExpenses.map(c => {
                  const Icon = CATEGORY_ICON_MAP[c.icon ?? ''] ?? Tag
                  return (
                    <button key={c.id} type="button" onClick={() => setActiveCategory(activeCategory === c.id ? null : (c.id ?? null))} style={pillStyle(activeCategory === c.id)}>
                      <Icon size={14} color="currentColor" strokeWidth={1.8} />
                      <span>{c.name}</span>
                    </button>
                  )
                })}
              </div>
              {!selectMode && listed.length > 0 && (
                <button type="button" className="hidden lg:inline-flex" onClick={() => setSelectMode(true)} style={{ padding: '8px 14px', borderRadius: 14, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: "'Manrope', sans-serif", background: 'var(--aurora-glass)', color: 'var(--aurora-lo)', border: '1px solid transparent', whiteSpace: 'nowrap', flexShrink: 0 }}>
                  {t.expenses.variable.selectMode}
                </button>
              )}
            </div>
          )}

          {/* Mobile: day-grouped GlassCard rows (only one of the two lists is rendered) */}
          {!isDesktop && <div style={{ paddingBottom: 'var(--page-pad-bottom)' }} onClick={() => setOpenSwipeId(null)}>
            {listLoading ? <ListSkeleton /> : listFailed ? <QueryError onRetry={listRetry} /> : listed.length === 0 ? (
              <GlassCard radius={18}>
                <div className="empty-state">
                  <Receipt size={40} color="var(--aurora-faint)" style={{ marginBottom: 4 }} />
                  <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 16, fontWeight: 700, color: 'var(--aurora-hi)', margin: 0 }}>{t.expenses.variable.noExpenses}</p>
                  <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', margin: 0 }}>{t.expenses.variable.noExpensesSubtitle}</p>
                <EmptyStateAction label={t.firstRun.emptyExpense} onClick={openAdd} />
                </div>
              </GlassCard>
            ) : (
              shownGroups.map(({ date, dayNum, weekday, full, items, dayTotal, dayCount }, gi) => (
                <DayCard key={date} dayNum={dayNum} weekday={weekday} full={full} summary={daySummary(dayCount, dayTotal)} action={gi === 0 && !selectMode ? selectButton : undefined}>
                  {items.map(e => (
                    <SwipeableRow key={e.id} radius={0} disabled={!rowActions(e, offline, isMine(e.created_by)).canDelete} onDelete={() => removeWithUndo(e.id!)} isOpen={openSwipeId === e.id} onOpen={() => setOpenSwipeId(e.id!)}>
                      <DenseRow rowId={e.id} onClick={() => rowClick(e)} onLongPress={() => startSelectWith(e)} selected={selectedIds.has(e.id!)}>
                        {rowMain(e)}
                        {rowAmount(e)}
                        {rowOwner(e)}
                      </DenseRow>
                    </SwipeableRow>
                  ))}
                </DayCard>
              ))
            )}
          </div>}

          {/* Desktop: day-grouped GlassCard rows */}
          {isDesktop && <div>
            {listLoading ? <ListSkeleton /> : listFailed ? <QueryError onRetry={listRetry} /> : listed.length === 0 ? (
              <GlassCard radius={20}>
                <div className="empty-state">
                  <Receipt size={40} color="var(--aurora-faint)" style={{ marginBottom: 4 }} />
                  <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 16, fontWeight: 700, color: 'var(--aurora-hi)', margin: 0 }}>{t.expenses.variable.noExpenses}</p>
                  <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', margin: 0 }}>{t.expenses.variable.noExpensesSubtitle}</p>
                <EmptyStateAction label={t.firstRun.emptyExpense} onClick={openAdd} />
                </div>
              </GlassCard>
            ) : (
              shownGroups.map(({ date, dayNum, weekday, full, items, dayTotal, dayCount }) => (
                <DayCard key={date} dayNum={dayNum} weekday={weekday} full={full} summary={daySummary(dayCount, dayTotal)}>
                  {items.map(e => {
                    const actions = rowActions(e, offline, isMine(e.created_by))
                    return (
                      <DenseRow className="expense-row" key={e.id} rowId={e.id} onClick={() => rowClick(e)} selected={selectedIds.has(e.id!)}>
                        {rowMain(e)}
                        <div className="row-end" style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }} onClick={ev => { if (!selectMode) ev.stopPropagation() }}>
                          {rowOwner(e)}
                          {rowAmount(e)}
                          <span className="expense-actions" style={{ display: 'inline-flex', gap: 4 }}>
                            {!selectMode && isMine(e.created_by) && <button onClick={() => openEdit(e)} disabled={!actions.canEdit} className="btn-icon" aria-label={t.common.edit} title={t.common.edit} style={{ color: 'var(--aurora-faint)' }}><Edit2 size={13} /></button>}
                            {!selectMode && isMine(e.created_by) && <button onClick={() => removeWithUndo(e.id!)} disabled={!actions.canDelete} className="btn-icon" aria-label={t.common.delete} title={t.common.delete} style={{ color: 'var(--aurora-faint)' }}><Trash2 size={13} /></button>}
                          </span>
                        </div>
                      </DenseRow>
                    )
                  })}
                </DayCard>
              ))
            )}
          </div>}

        </div>

        {/* Right panel — desktop only: the Dashboard budget card, every row opens that category */}
        {/* Natural height: the whole category list shows, the page scrolls (an inner scroller cut it off) */}
        <div className="hidden lg:block" style={{ width: 340, flexShrink: 0, margin: '20px 20px 20px 0', borderRadius: 20 }}>
          <div className="pace-slot">{paceCard(170)}</div>
          <BudgetOverviewCard
            title={t.expenses.variable.categoriesAndBudget}
            items={budgetItems.sort(compareBudget((x: BudgetOverviewItem) => budgetLevel(x.shared?.spent ?? x.spent, x.limit, limitIsFixedOnly(categories.find(c => c.id === x.categoryId)))))}
            categories={categories}
            onRowClick={openCategory}
            empty={(
              <div style={{ textAlign: 'center', padding: '12px 0', color: 'var(--aurora-faint)', fontSize: 13, fontFamily: "'Manrope', sans-serif" }}>
                <div>{t.dashboard.noLimits}</div>
                <div style={{ fontSize: 13, marginTop: 4 }}>{t.dashboard.setInCategories}</div>
              </div>
            )}
          />
        </div>

      </div>


      <CompactModal
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        icon={ArrowDown} iconColor="#FB7185" iconBg="rgba(251,113,133,.16)"
        title={editing ? t.expenses.variable.editTitle : t.expenses.variable.addTitle}
        submitLabel={editing ? t.common.saveChanges : t.common.save}
        onSubmit={() => handleSave()}
        onSubmitMore={editing ? undefined : () => handleSave(true)}
        submitMoreLabel={t.fab.saveAndContinue}
        autoFocusAmount={!editing}
        onDelete={editing?.id ? () => { const id = editing.id!; setSheetOpen(false); removeWithUndo(id) } : undefined}
        submitDisabled={missingIn(form) !== null}
        submitHint={missingHint(missingIn(form), t)}
        onImportCsv={editing ? undefined : () => { setSheetOpen(false); setTimeout(() => setCsvOpen(true), 150) }}
      >
        <AddedSoFar items={added} />
        <ExpenseFields
          key={round}
          form={form} setForm={setForm}
          editing={!!editing} originalCategoryId={editing?.categoryId}
          budget={formBudget && { ...formBudget, shared: sharedBudgetOf(form.categoryId) }}
          focusAmount={round > 0}
        />
      </CompactModal>

      {selectMode && (
        <BulkBar
          count={selectedIds.size}
          total={listed.length}
          hint={t.expenses.variable.selectHint}
          countLabel={t.expenses.categories.selectedCount}
          selectAllLabel={t.common.selectAll}
          cancelLabel={t.common.cancel}
          onCancel={exitSelectMode}
          onSelectAll={() => setSelectedIds(new Set(listed.map(e => e.id!)))}
        >
          <button onClick={() => setBulkCatOpen(true)} disabled={selectedIds.size === 0} style={{ padding: '8px 16px', borderRadius: 12, border: 'none', cursor: selectedIds.size === 0 ? 'not-allowed' : 'pointer', opacity: selectedIds.size === 0 ? 0.5 : 1, fontWeight: 700, fontSize: 13, color: 'var(--aurora-on-fill)', background: 'var(--aurora-fill)', fontFamily: "'Outfit', sans-serif" }}>
            {t.expenses.variable.bulkChangeCategory}
          </button>
          <button onClick={() => setBulkDeleteOpen(true)} disabled={selectedIds.size === 0} aria-label={t.expenses.categories.bulkDelete} style={{ width: 36, height: 36, borderRadius: 12, border: '1px solid rgba(251,113,133,0.3)', background: 'rgba(251,113,133,0.1)', color: 'var(--aurora-rose)', cursor: selectedIds.size === 0 ? 'not-allowed' : 'pointer', opacity: selectedIds.size === 0 ? 0.5 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Trash2 size={15} />
          </button>
        </BulkBar>
      )}

      <CompactModal
        open={bulkCatOpen}
        onClose={() => setBulkCatOpen(false)}
        icon={Tag} iconColor="var(--aurora-violet)" iconBg="color-mix(in srgb, var(--aurora-violet) 16%, transparent)"
        title={t.expenses.variable.bulkCategoryTitle.replace('{n}', String(selectedIds.size))}
        onSubmit={() => setBulkCatOpen(false)}
        submitDisabled
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {categories.filter(c => c.type === 'expense' && c.id).map(c => {
            const Icon = CATEGORY_ICON_MAP[c.icon ?? ''] ?? Tag
            return (
              <button key={c.id} type="button" disabled={bulkBusy} onClick={() => void applyBulkCategory(c.id!)} style={pillStyle(false)}>
                <Icon size={14} color="currentColor" strokeWidth={1.8} />
                <span>{c.name}</span>
              </button>
            )
          })}
        </div>
      </CompactModal>

      <ConfirmDialog
        open={bulkDeleteOpen}
        message={pluralText(selectedIds.size, t.expenses.variable.bulkDeleteConfirm, locale)}
        onConfirm={() => void deleteSelected()}
        onCancel={() => setBulkDeleteOpen(false)}
      />

    </div>
  )
}
