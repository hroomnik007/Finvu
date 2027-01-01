import { useState, useMemo, useEffect, useCallback, useRef } from 'react'
import type { Page } from '../App'
import { TagsSection } from '../components/TagsSection'
import { usePageAdd } from '../hooks/usePageAdd'
import { DialogHeader } from '../components/DialogHeader'
import { useDismiss } from '../hooks/useDismiss'
import { useModalA11y } from '../hooks/useModalA11y'
import { Check, Pencil, Trash2, Tag, Users } from 'lucide-react'
import { EmptyStateAction } from '../components/EmptyStateAction'
import { DndContext, closestCenter, MouseSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, rectSortingStrategy, arrayMove } from '@dnd-kit/sortable'
import { useSaveFeedback } from '../hooks/useSaveFeedback'
import { useSubmitGuard } from '../hooks/useSubmitGuard'
import { CompactModal } from '../components/CompactModal'
import { BulkBar } from '../components/BulkBar'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { requestReveal } from '../utils/smoothFold'
import { GlassCard } from '../components/GlassCard'
import { ListSkeleton, QueryError } from '../components/QueryState'
import { HeroCard } from '../components/HeroCard'
import { CATEGORY_ICON_MAP } from '../utils/categoryIcons'
import { useCategories } from '../hooks/useCategories'
import { useVariableExpenses } from '../hooks/useVariableExpenses'
import { useFixedExpenses, isFixedExpenseDue } from '../hooks/useFixedExpenses'
import { useFormatters } from '../hooks/useFormatters'
import { useBudgetStatus } from '../hooks/useBudgetStatus'
import { PageHead } from '../components/PageHead'
import { CountUp } from '../components/CountUp'
import { useTranslation } from '../i18n'
import { showErrorToast } from '../lib/toastStore'
import { apiErrorMessage } from '../utils/apiError'
import { pluralText } from '../utils/plural'
import { reorderCategories as reorderCategoriesApi, shareCategories } from '../api/categories'
import { useAuth } from '../context/AuthContext'
import type { Category } from '../types'
import AmountInput from '../components/AmountInput'
import { decimalSeparator, formatAmountInput, parseAmountInput } from '../utils/amountInput'
import { sharedFixedLimit, sharedLimitFor } from '../utils/sharedLimit'
import { budgetLevel, compareBudget, limitIsFixedOnly, leftOf, isPastLimit } from '../utils/budgetLevel'
import { useSharedBudgets } from '../hooks/useSharedBudgets'
import { ArrangeCategoryRow, CategoryGroup, type BudgetStatus, type CategoryRowProps } from '../components/categories/CategoryRows'
import { SEARCH_TEXT_KEY } from '../utils/searchTag'

const selectBtnStyle = (active: boolean): React.CSSProperties => ({
  padding: '7px 14px', borderRadius: 12, fontSize: 13, fontWeight: 600, cursor: 'pointer',
  fontFamily: "'Manrope', sans-serif",
  background: active ? 'color-mix(in srgb, var(--aurora-violet) 18%, transparent)' : 'var(--aurora-glass)',
  color: active ? 'var(--aurora-violet-text)' : 'var(--aurora-lo)',
  border: active ? '1px solid color-mix(in srgb, var(--aurora-violet) 45%, transparent)' : '1px solid transparent',
})

const PRESET_COLORS = [
  '#ef4444', '#f97316', '#f59e0b', '#22c55e',
  '#10b981', '#06b6d4', '#3b82f6', '#A78BFA',
  '#7C3AED', '#a855f7', '#ec4899', '#9D84D4',
]

const PRESET_ICONS = [
  '🍔', '🛒', '🚗', '🏠', '💊', '🎉', '👕', '📚',
  '✈️', '🎮', '🐾', '💇', '🏋️', '📱', '💡', '🍕',
  '☕', '🎬', '🛻', '🏥', '🎓', '🌿', '🧴', '💰',
]

const formInput: React.CSSProperties = {
  width: '100%', padding: 0, background: 'transparent', border: 'none', outline: 'none',
  color: 'var(--aurora-hi)', fontFamily: "'Manrope', sans-serif", fontSize: 15, fontWeight: 600,
}

/** A field with its label always visible: a filled "300" alone says nothing. */
function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="name-field" style={{ display: 'block', background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 14, padding: '8px 14px 9px', cursor: 'text' }}>
      <span style={{ display: 'block', fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', marginBottom: 2 }}>{label}</span>
      {children}
    </label>
  )
}

// Income has no categories: the income form never offers one
type CategoryTab = 'expense' | 'tags'
const TABS: CategoryTab[] = ['expense', 'tags']

export function CategoriesPage({ showToast, onNavigate }: { showToast: (msg: string) => void; onNavigate?: (page: Page) => void }) {
  const { categories, isLoading: listLoading, isError: listError, refetch: listRetry, addCategory, updateCategory, deleteCategory, reload } = useCategories()
  const listFailed = listError && categories.length === 0
  const { formatAmount, formatAmountWhole, formatPercent } = useFormatters()
  const { t, locale } = useTranslation()
  const feedback = useSaveFeedback()
  // Saves started from the confirm dialogs (not via the modal's own button)
  const saveGuard = useSubmitGuard()
  const now = new Date()
  const { variableExpenses } = useVariableExpenses(now.getMonth() + 1, now.getFullYear())
  // This month's list: a quarterly / yearly item is only in it when charged this month
  const { fixedExpenses } = useFixedExpenses(now.getMonth() + 1, now.getFullYear())

  const { user } = useAuth()
  const sharingOn = !!user?.household_enabled
  const { familyStatuses, familySplit } = useSharedBudgets(categories, now.getMonth() + 1, now.getFullYear())

  // Deep link from Rozpočet (Prehľad, Variabilné): open the category in the middle of the screen
  useEffect(() => {
    if (listLoading || categories.length === 0) return
    let id: string | null = null
    try { id = sessionStorage.getItem('finvu_focus_category') } catch { /* private mode */ }
    if (!id) return
    const focusId = id
    const timer = window.setTimeout(() => {
      try { sessionStorage.removeItem('finvu_focus_category') } catch { /* private mode */ }
      const el = Array.from(document.querySelectorAll<HTMLElement>(`[data-cat-id="${focusId}"]`)).find(e => e.offsetParent !== null)
      if (!el) return
      focusedRef.current = true
      setOpenId(focusId)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [listLoading, categories.length])

  // The cards list your own spending, like the Variabilné / Fixné tabs. A shared
  // category's limit is common, so it also gets a family line: what the whole
  // family spent in it (the same figure the Dashboard shows in the family view).
  const budgetStatuses = useBudgetStatus({ categories, variableExpenses, fixedExpenses, month: now.getMonth() + 1, year: now.getFullYear() })
  // O9: the summary counts like the cards: a shared category with the whole
  // family's spend (its limit is common), an own category with yours
  const heroStatuses = useMemo(() =>
    budgetStatuses.map(b => familyStatuses.find(f => f.categoryId === b.categoryId) ?? b),
  [budgetStatuses, familyStatuses])

  // What the cards show: the budget status of a category with a limit, or — for an
  // expense category without one — just what was spent in it this month (own
  // variable expenses plus own fixed expenses already due). The hero keeps using
  // `budgetStatuses`, which only covers categories with a limit.
  const cardStatuses = useMemo(() => {
    const month = now.getMonth() + 1
    const year = now.getFullYear()
    const withLimit = new Set(budgetStatuses.map(b => b.categoryId))
    const extra: BudgetStatus[] = categories
      .filter(c => c.type === 'expense' && c.id && !withLimit.has(c.id))
      .map(c => ({
        categoryId: c.id!, categoryName: c.name, categoryIcon: c.icon, categoryColor: c.color,
        spent:
          variableExpenses.filter(e => e.categoryId === c.id).reduce((sum, e) => sum + e.amount, 0) +
          fixedExpenses.filter(f => f.categoryId === c.id && isFixedExpenseDue(f.dayOfMonth, month, year, new Date())).reduce((sum, f) => sum + f.amount, 0),
        limit: 0, percentage: 0, isWarning: false, isOver: false,
      }))
    return [...budgetStatuses, ...extra]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [budgetStatuses, categories, variableExpenses, fixedExpenses])

  const levelOfStatus = useCallback((b: BudgetStatus) => budgetLevel(b.spent, b.limit, limitIsFixedOnly(categories.find(c => c.id === b.categoryId))), [categories])

  const [sheetOpen, setSheetOpen] = useState(false)
  const [editing, setEditing] = useState<Category | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [tab, setTab] = useState<CategoryTab>('expense')
  // The row whose detail is open
  const [openId, setOpenId] = useState<string | null>(null)
  const focusedRef = useRef(false)
  // The opened detail must be on the screen, not under the bottom menu
  useEffect(() => {
    if (!openId) return
    const detail = document.querySelector<HTMLElement>(`[data-cat-id="${openId}"] > .cat-detail`)
    if (focusedRef.current) detail?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    else if (detail) requestReveal(detail)
    focusedRef.current = false
  }, [openId])
  // Desktop: the detail floats, so a click elsewhere or Esc closes it
  const closeDetail = useCallback(() => setOpenId(null), [])
  useDismiss(openId && window.matchMedia('(min-width: 1024px)').matches ? `[data-cat-id="${openId}"]` : null, closeDetail)
  const [autoLimitWarning, setAutoLimitWarning] = useState(false)
  const { panelRef: autoLimitModalRef, titleId: autoLimitModalTitleId, dialogProps: autoLimitModalProps } = useModalA11y({ open: autoLimitWarning, onClose: () => setAutoLimitWarning(false), role: 'alertdialog' })

  // Local order for optimistic drag updates — synced during render
  const [localIds, setLocalIds] = useState<string[]>([])
  const [prevCatKey, setPrevCatKey] = useState('')
  const catKey = categories.map(c => c.id).join(',')
  if (catKey !== prevCatKey) {
    setPrevCatKey(catKey)
    setLocalIds(categories.map(c => c.id!))
  }

  const sortedCategories = useMemo(() => {
    if (localIds.length === 0) return categories
    const map = new Map(categories.map(c => [c.id!, c]))
    return [
      ...localIds.flatMap(id => { const c = map.get(id); return c ? [c] : [] }),
      ...categories.filter(c => !localIds.includes(c.id!)),
    ]
  }, [categories, localIds])
  const tabCategories = useMemo(() => sortedCategories.filter(c => c.type === 'expense'), [sortedCategories])
  // What a row counts: a shared category the whole family, the others only you
  const statusOf = useCallback((id?: string) => heroStatuses.find(b => b.categoryId === id) ?? cardStatuses.find(b => b.categoryId === id), [heroStatuses, cardStatuses])
  // Over the limit or close to it first (worst on top), then the rest in the user's own order
  const { loudCategories, calmCategories } = useMemo(() => {
    const isLoud = (c: Category) => { const st = statusOf(c.id); return !!st && ['over', 'near'].includes(levelOfStatus(st)) }
    const bySeverity = compareBudget(levelOfStatus)
    return {
      loudCategories: tabCategories.filter(isLoud).sort((a, b) => bySeverity(statusOf(a.id)!, statusOf(b.id)!)),
      calmCategories: tabCategories.filter(c => !isLoud(c)),
    }
  }, [tabCategories, statusOf, levelOfStatus])

  const sensors = useSensors(
    useSensor(MouseSensor),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 400, tolerance: 8 },
    }),
  )

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return

    const oldIdx = localIds.indexOf(String(active.id))
    const newIdx = localIds.indexOf(String(over.id))
    if (oldIdx === -1 || newIdx === -1) return

    const newIds = arrayMove(localIds, oldIdx, newIdx)
    setLocalIds(newIds)

    try {
      await reorderCategoriesApi(newIds.map((id, i) => ({ id, order: i })))
      reload()
    } catch {
      reload()
    }
  }

  const [name, setName] = useState('')
  const [color, setColor] = useState(PRESET_COLORS[6])
  const [icon, setIcon] = useState('🛒')
  const [budgetLimit, setBudgetLimit] = useState('')
  const [catType, setCatType] = useState<'income' | 'expense'>('expense')
  const [autoLimit, setAutoLimit] = useState(true)
  const [limitReserve, setLimitReserve] = useState('')
  const [sharedFlag, setSharedFlag] = useState(false)

  // Bulk edit: selection mode turns card taps into toggling the selection
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulkLimit, setBulkLimit] = useState('')
  const [bulkColor, setBulkColor] = useState<string | null>(null)
  const [bulkShared, setBulkShared] = useState<'keep' | 'share' | 'unshare'>('keep')
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [shareConfirm, setShareConfirm] = useState<null | 'single' | 'bulk'>(null)

  function toggleSelected(cat: Category) {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(cat.id!)) next.delete(cat.id!); else next.add(cat.id!)
      return next
    })
  }

  function exitSelectMode() { setSelectMode(false); setSelectedIds(new Set()) }

  function openBulk() {
    setBulkLimit(''); setBulkColor(null); setBulkShared('keep')
    setBulkOpen(true)
  }

  function requestApplyBulk() {
    if (bulkShared === 'share') setShareConfirm('bulk')
    else void applyBulk()
  }

  async function applyBulk() {
    const ids = [...selectedIds]
    const limit = parseAmountInput(bulkLimit) ?? NaN
    setBulkBusy(true)
    let failed = 0
    for (const id of ids) {
      const changes: Partial<Category> = {}
      if (Number.isFinite(limit) && limit > 0) { changes.budgetLimit = limit; changes.autoLimit = false }
      if (bulkColor) changes.color = bulkColor
      if (Object.keys(changes).length > 0) {
        try { await updateCategory(id, changes) } catch { failed++ }
      }
    }
    if (bulkShared !== 'keep') {
      try { await shareCategories(ids.filter(id => categories.find(c => c.id === id)?.type === 'expense'), bulkShared === 'share') } catch { failed++ }
    }
    await reload()
    setBulkBusy(false)
    setBulkOpen(false)
    if (failed > 0) showErrorToast(t.expenses.categories.bulkPartialError.replace('{n}', String(failed)))
    else showToast(t.expenses.categories.bulkDone.replace('{n}', String(ids.length)))
    exitSelectMode()
  }

  async function deleteSelected() {
    setBulkBusy(true)
    let blocked = 0
    for (const id of selectedIds) {
      try { await deleteCategory(id) } catch { blocked++ }
    }
    await reload()
    setBulkBusy(false)
    setBulkDeleteOpen(false)
    if (blocked > 0) showErrorToast(pluralText(blocked, t.expenses.categories.bulkDeleteBlocked, locale))
    if (selectedIds.size - blocked > 0) showToast(t.expenses.categories.bulkDeleted.replace('{n}', String(selectedIds.size - blocked)))
    exitSelectMode()
  }

  function openAdd() {
    setEditing(null); setName(''); setColor(PRESET_COLORS[6]); setIcon('🛒'); setBudgetLimit(''); setCatType('expense'); setAutoLimit(false); setLimitReserve(''); setSharedFlag(false)
    setSheetOpen(true)
  }
  // The bottom nav's "+" opens this page's own form (it replaced the floating button)
  usePageAdd(() => { if (sheetOpen || deleteId !== null) return; if (selectMode) exitSelectMode(); openAdd() })

  function openEdit(cat: Category) {
    setEditing(cat); setName(cat.name); setColor(cat.color); setIcon(cat.icon)
    setBudgetLimit(cat.budgetLimit != null ? formatAmountInput(cat.budgetLimit, decimalSeparator(locale)) : ''); setCatType(cat.type)
    setAutoLimit(cat.hasFixedExpenses ? (cat.autoLimit ?? true) : false)
    // A shared category with household fixed expenses edits the common reserve
    const reserve = sharedFixedLimit(cat)?.reserve ?? cat.limitReserve
    setLimitReserve(reserve ? formatAmountInput(reserve, decimalSeparator(locale)) : '')
    setSharedFlag(cat.shared ?? false)
    setSheetOpen(true)
  }

  function closeSheet() { setSheetOpen(false); setEditing(null) }

  // Editing a shared category in which some member has fixed expenses: the limit
  // is their total plus the common reserve, so only the reserve is editable
  const editingSharedFixed = editing && sharedFlag ? sharedFixedLimit(editing) : null

  async function handleSave() {
    if (!name.trim()) return
    // Sharing rewrites the other members' limits, so ask before it happens
    if (editing?.id != null && sharedFlag && !editing.shared) {
      setShareConfirm('single')
      return
    }

    if (editing?.id != null) {
      const wasManual = editing.autoLimit === false
      const isNowAuto = autoLimit === true
      const hasExistingLimit = editing.budgetLimit != null && editing.budgetLimit > 0
      if (wasManual && isNowAuto && hasExistingLimit) {
        setAutoLimitWarning(true)
        return
      }
      await doSave()
    } else {
      await doSave()
    }
  }

  function parseReserve(raw: string): number {
    const v = parseAmountInput(raw) ?? NaN
    return Number.isFinite(v) && v > 0 ? v : 0
  }

  async function doSave(requestedAutoLimit = autoLimit) {
    if (!name.trim()) return
    // Shared categories have one common manual limit
    const effectiveAutoLimit = sharedFlag ? false : requestedAutoLimit
    try {
      if (editing?.id != null) {
        const limit = effectiveAutoLimit ? undefined : (parseAmountInput(budgetLimit) ?? undefined)
        await updateCategory(editing.id, {
          name: name.trim(), color, icon,
          autoLimit: effectiveAutoLimit,
          // With auto limit (or a shared category with household fixed expenses) the
          // reserve for variable spending is added on top of the fixed total
          ...(effectiveAutoLimit || editingSharedFixed
            ? { limitReserve: parseReserve(limitReserve) }
            : { budgetLimit: limit && limit > 0 ? limit : undefined }),
        })
        if (sharedFlag !== (editing.shared ?? false)) {
          try {
            await shareCategories([editing.id], sharedFlag)
          } catch (err: unknown) {
            showErrorToast(apiErrorMessage(err, t.expenses.categories.deleteError, t))
          }
          await reload()
        }
      } else {
        const limit = effectiveAutoLimit ? undefined : (parseAmountInput(budgetLimit) ?? undefined)
        await addCategory({
          name: name.trim(), color, icon, type: catType,
          autoLimit: effectiveAutoLimit,
          ...(effectiveAutoLimit ? {} : { budgetLimit: limit && limit > 0 ? limit : undefined }),
        })
      }
      closeSheet()
      feedback.saved()
    } catch {
      feedback.failed()
    }
  }

  async function handleDelete(id: string) {
    try {
      await deleteCategory(id)
    } catch (err: unknown) {
      showErrorToast(apiErrorMessage(err, t.expenses.categories.deleteError, t))
    }
    setDeleteId(null)
  }

  const heroTotalSpent = heroStatuses.reduce((s, b) => s + b.spent, 0)
  const heroTotalLimit = heroStatuses.reduce((s, b) => s + b.limit, 0)
  const heroLeft = leftOf(heroTotalLimit, heroTotalSpent)
  // Where the money went: every category with a limit, in its own colour, the largest first
  const heroParts = heroStatuses.filter(b => b.spent > 0).sort((a, b) => b.spent - a.spent)
    .map(b => ({ id: b.categoryId, name: b.categoryName, spent: b.spent, color: categories.find(c => c.id === b.categoryId)?.color ?? 'var(--aurora-out)' }))
  const expenseTotal = categories.filter(c => c.type === 'expense').reduce((sum, c) => sum + (statusOf(c.id)?.spent ?? 0), 0)
  const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate()
  // Fixed payments still to come aren't free money; the family's are not known here
  const fixedToComeOf = (cat: Category) => cat.shared
    ? (cat.sharedFixedTotal ? undefined : 0)
    : fixedExpenses.filter(f => f.categoryId === cat.id && !isFixedExpenseDue(f.dayOfMonth, now.getMonth() + 1, now.getFullYear(), now)).reduce((sum, f) => sum + f.amount, 0)
  const showPayments = (cat: Category) => {
    try { sessionStorage.setItem(SEARCH_TEXT_KEY, cat.name) } catch { /* private mode: Hľadať opens empty */ }
    onNavigate?.('search')
  }

  const tabLabels: Record<CategoryTab, string> = { expense: t.expenses.categories.title, tags: t.tags.title }
  const pickTab = (next: CategoryTab) => { setTab(next); setOpenId(null); exitSelectMode() }
  const rowOf = (cat: Category): CategoryRowProps => ({
    cat, status: statusOf(cat.id), split: cat.shared ? familySplit(cat) : undefined,
    totalSpent: expenseTotal, daysLeft, fixedToCome: fixedToComeOf(cat),
    open: openId === cat.id, onToggle: () => setOpenId(id => (id === cat.id ? null : cat.id!)),
    onEdit: () => openEdit(cat), onShowPayments: () => showPayments(cat),
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, overflowY: 'auto' }}>

      <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden' }}>

        <div style={{ flex: 1, overflowY: 'auto', touchAction: 'pan-y', padding: `20px calc(20px + var(--page-inset, 0px))`, display: 'flex', flexDirection: 'column', gap: 8 }}>

          <PageHead gap={8} summary={formatAmount(heroTotalSpent)} />
          {/* Hero wallet card */}
          <HeroCard variant="expense" compact>
            <div className="quiet-line">{t.expenses.categories.spentFromBudget} · {t.dashboard.budgetThisMonth}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: '0 16px' }}>
              <span className="big-sum"><CountUp value={heroTotalSpent}>{v => formatAmount(v)}</CountUp></span>
              {heroTotalLimit > 0 && (
                <span className="quiet-line lg:hidden">{t.expenses.categories.limitShare.replace('{pct}', formatPercent((heroTotalSpent / heroTotalLimit) * 100))}</span>
              )}
              {heroTotalLimit > 0 && (
                <span className="quiet-line hidden lg:inline">
                  {t.expenses.categories.ofLimit.replace('{amount}', formatAmountWhole(heroTotalLimit))} · <b style={{ color: heroLeft < 0 ? 'var(--aurora-over)' : 'var(--aurora-hi)' }}>
                    {(heroLeft < 0 ? t.dashboard.budgetOverBy : t.expenses.categories.leftAmount).replace('{amount}', formatAmount(Math.abs(heroLeft)))}
                  </b>
                </span>
              )}
            </div>
            {heroTotalLimit > 0 && (
              <div role="img" aria-label={heroParts.map(p => `${p.name} ${formatAmount(p.spent)}`).join(', ')} style={{ display: 'flex', gap: 2, height: 14, borderRadius: 99, marginTop: 12, overflow: 'hidden', background: 'color-mix(in srgb, var(--aurora-hi) 13%, transparent)' }}>
                {heroParts.map(p => <span key={p.id} title={`${p.name} ${formatAmount(p.spent)}`} style={{ width: `${(p.spent / Math.max(heroTotalLimit, heroTotalSpent)) * 100}%`, background: p.color }} />)}
              </div>
            )}
            {/* Phone: the same row of figures as on the other coloured cards (M5) */}
            {heroTotalLimit > 0 && (
              <div className="lg:hidden"><div className="hero-strip" style={{ marginTop: 14 }}>
                <div><span className="hs-l">{t.expenses.categories.limitCell}</span><span className="hs-v">{formatAmountWhole(heroTotalLimit)}</span></div>
                <div><span className="hs-l">{t.dashboard.budgetRemaining}</span><span className="hs-v" style={heroLeft < 0 ? { color: 'var(--aurora-over)' } : undefined}>{formatAmount(heroLeft)}</span></div>
                <div><span className="hs-l">{t.dashboard.budgetOverTotal}</span><span className="hs-v">{heroStatuses.filter(b => isPastLimit(b.spent, b.limit)).length}</span></div>
              </div></div>
            )}
          </HeroCard>

          {listLoading ? <ListSkeleton /> : listFailed ? <QueryError onRetry={listRetry} /> : categories.length === 0 ? (
            <GlassCard radius={18}>
              <div className="empty-state">
                <Tag size={40} color="var(--aurora-faint)" style={{ marginBottom: 4 }} />
                <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 16, fontWeight: 700, color: 'var(--aurora-hi)', margin: 0 }}>{t.expenses.categories.noCategories}</p>
                <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', margin: 0 }}>{t.expenses.categories.noCategoriesSubtitle}</p>
                <EmptyStateAction label={t.firstRun.emptyCategory} onClick={openAdd} />
              </div>
            </GlassCard>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 8 }}>
                <div className="seg on-page" role="group" aria-label={t.expenses.categories.title} style={{ flex: 1, maxWidth: 440 }}>
                  <span className="seg-thumb" aria-hidden style={{ width: `calc((100% - 8px) / ${TABS.length})`, transform: `translateX(${TABS.indexOf(tab) * 100}%)` }} />
                  {TABS.map(k => <button key={k} type="button" aria-pressed={tab === k} onClick={() => pickTab(k)}>{tabLabels[k]}</button>)}
                </div>
                {tab !== 'tags' && (
                  <button type="button" className={selectMode ? 'round-btn is-on' : 'round-btn'} aria-pressed={selectMode} aria-label={t.expenses.categories.arrange} title={t.expenses.categories.arrange}
                    onClick={() => { if (selectMode) exitSelectMode(); else { setOpenId(null); setSelectMode(true) } }}>
                    {selectMode ? <Check size={18} aria-hidden /> : <Pencil size={16} aria-hidden />}
                  </button>
                )}
              </div>

              {tab !== 'tags' && (selectMode ? (
                <div className="cat-board is-arranging">
                  <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                    <SortableContext items={tabCategories.map(c => c.id!)} strategy={rectSortingStrategy}>
                      {tabCategories.map(cat => <ArrangeCategoryRow key={cat.id} cat={cat} selected={selectedIds.has(cat.id!)} onToggle={() => toggleSelected(cat)} />)}
                    </SortableContext>
                  </DndContext>
                </div>
              ) : tabCategories.length === 0 ? (
                <GlassCard radius={18}><p className="quiet-line" style={{ margin: 0 }}>{t.expenses.categories.noCategories}</p></GlassCard>
              ) : (
                <div className="cat-board">
                  {loudCategories.length > 0 && (
                    <section>
                      <h2 className="cat-group"><i style={{ background: 'var(--aurora-over)' }} />{t.expenses.categories.groupLoud}<span>{loudCategories.length}</span></h2>
                      <CategoryGroup rows={loudCategories.map(rowOf)} />
                    </section>
                  )}
                  {calmCategories.length > 0 && (
                    <section>
                      {loudCategories.length > 0 && <h2 className="cat-group"><i style={{ background: 'var(--aurora-emerald)' }} />{t.expenses.categories.groupCalm}<span>{calmCategories.length}</span></h2>}
                      <CategoryGroup rows={calmCategories.map(rowOf)} />
                    </section>
                  )}
                </div>
              ))}
            </>
          )}

          {/* Trips and projects across categories (N7) */}
          {tab === 'tags' && categories.length > 0 && <TagsSection onNavigate={onNavigate} />}

          {/* Room under the last section for the bottom nav. flexShrink 0: an empty
              item of this scrolling flex column would otherwise shrink to nothing
              and the nav covered the tags */}
          <div className="lg:hidden" style={{ height: 'var(--page-pad-bottom)', flexShrink: 0 }} />
        </div>

      </div>


      {/* Bulk action bar */}
      {selectMode && (
        <BulkBar
          count={selectedIds.size}
          total={tabCategories.length}
          hint={t.expenses.categories.selectHint}
          countLabel={t.expenses.categories.selectedCount}
          selectAllLabel={t.common.selectAll}
          cancelLabel={t.common.cancel}
          onCancel={exitSelectMode}
          onSelectAll={() => setSelectedIds(new Set(tabCategories.map(c => c.id!)))}
        >
          <button onClick={openBulk} disabled={selectedIds.size === 0} style={{ padding: '8px 16px', borderRadius: 12, border: 'none', cursor: selectedIds.size === 0 ? 'not-allowed' : 'pointer', opacity: selectedIds.size === 0 ? 0.5 : 1, fontWeight: 700, fontSize: 13, color: 'var(--aurora-on-fill)', background: 'var(--aurora-fill)', fontFamily: "'Outfit', sans-serif" }}>
            {t.expenses.categories.bulkEdit}
          </button>
          <button onClick={() => setBulkDeleteOpen(true)} disabled={selectedIds.size === 0} aria-label={t.expenses.categories.bulkDelete} style={{ width: 36, height: 36, borderRadius: 12, border: '1px solid rgba(251,113,133,0.3)', background: 'rgba(251,113,133,0.1)', color: 'var(--aurora-rose)', cursor: selectedIds.size === 0 ? 'not-allowed' : 'pointer', opacity: selectedIds.size === 0 ? 0.5 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Trash2 size={15} />
          </button>
        </BulkBar>
      )}

      <CompactModal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        icon={Tag} iconColor="var(--aurora-violet)" iconBg="color-mix(in srgb, var(--aurora-violet) 16%, transparent)"
        title={t.expenses.categories.bulkEditTitle.replace('{n}', String(selectedIds.size))}
        onSubmit={requestApplyBulk}
        submitDisabled={!bulkLimit && !bulkColor && bulkShared === 'keep'}
        submitting={bulkBusy}
      >
        <p style={{ fontSize: 13, color: 'var(--aurora-faint)', fontFamily: "'Manrope', sans-serif", margin: 0, lineHeight: 1.4 }}>{t.expenses.categories.bulkHint}</p>
        <AmountInput
          placeholder={`${t.expenses.categories.limitLabel} · ${t.expenses.categories.bulkLimitHint}`}
          value={bulkLimit}
          onValueChange={setBulkLimit}
          style={{ width: '100%', background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 14, padding: '11px 14px', color: 'var(--aurora-hi)', fontSize: 13, fontFamily: "'Manrope', sans-serif", outline: 'none', boxSizing: 'border-box' }}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, color: 'var(--aurora-faint)', fontWeight: 700, fontFamily: "'Manrope', sans-serif", marginRight: 2 }}>{t.expenses.categories.colorLabel}</span>
          {PRESET_COLORS.map(c => (
            <button
              key={c}
              type="button"
              onClick={() => setBulkColor(prev => (prev === c ? null : c))}
              style={{
                width: 22, height: 22, borderRadius: '50%', background: c, border: 'none', cursor: 'pointer', flexShrink: 0,
                boxShadow: bulkColor === c ? `0 0 0 2px var(--aurora-panel), 0 0 0 4px ${c}` : 'none',
              }}
            />
          ))}
        </div>
        {sharingOn && (
          <div style={{ display: 'flex', gap: 8 }}>
            {(['keep', 'share', 'unshare'] as const).map(v => (
              <button
                key={v}
                type="button"
                onClick={() => setBulkShared(v)}
                style={{ ...selectBtnStyle(bulkShared === v), flex: 1, padding: '9px 6px' }}
              >
                {v === 'keep' ? t.expenses.categories.bulkSharedKeep : v === 'share' ? t.expenses.categories.bulkShare : t.expenses.categories.bulkUnshare}
              </button>
            ))}
          </div>
        )}
      </CompactModal>

      <ConfirmDialog
        open={shareConfirm !== null}
        message={t.expenses.categories.shareConfirm}
        neutral
        onConfirm={() => {
          const which = shareConfirm
          setShareConfirm(null)
          if (which === 'single') void saveGuard.run(() => doSave())
          else if (which === 'bulk') void applyBulk()
        }}
        onCancel={() => setShareConfirm(null)}
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        message={pluralText(selectedIds.size, t.expenses.categories.bulkDeleteConfirm, locale)}
        onConfirm={deleteSelected}
        onCancel={() => setBulkDeleteOpen(false)}
      />

      {/* Edit/Add sheet */}
      <CompactModal
        open={sheetOpen}
        onClose={closeSheet}
        icon={Tag} iconColor="var(--aurora-violet)" iconBg="color-mix(in srgb, var(--aurora-violet) 16%, transparent)"
        title={editing ? t.expenses.categories.editTitle : t.expenses.categories.newTitle}
        submitLabel={editing ? t.common.saveChanges : t.fab.saveCategory}
        onSubmit={handleSave}
        onDelete={editing?.id ? () => { const id = editing.id!; closeSheet(); setDeleteId(id) } : undefined}
        submitDisabled={!name.trim()}
        submitHint={t.common.needName}
        submitting={saveGuard.pending}
      >
        <FormField label={t.expenses.categories.nameLabel}>
          <input
            type="text"
            placeholder={t.expenses.categories.namePlaceholder}
            value={name}
            onChange={e => setName(e.target.value)}
            disabled={editing?.shared === true}
            style={formInput}
          />
        </FormField>

        <div style={{ display: 'flex', gap: 10, overflowX: 'auto', padding: '2px 2px 4px' }}>
          {PRESET_ICONS.map((em, i) => {
            const Icon = CATEGORY_ICON_MAP[em] ?? Tag
            const selected = icon === em
            return (
              <button
                key={em}
                type="button"
                aria-label={t.common.iconOption.replace('{n}', String(i + 1))}
                aria-pressed={selected}
                onClick={() => setIcon(em)}
                style={{
                  width: 40, height: 40, borderRadius: '50%', flexShrink: 0,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: selected ? color : 'var(--aurora-glass)',
                  border: selected ? '1px solid transparent' : '1px solid transparent',
                  cursor: 'pointer', transition: 'all 0.12s',
                }}
              >
                <Icon size={17} color={selected ? '#fff' : 'var(--aurora-lo)'} strokeWidth={1.8} />
              </button>
            )
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, color: 'var(--aurora-faint)', fontWeight: 700, fontFamily: "'Manrope', sans-serif", marginRight: 2 }}>{t.expenses.categories.colorLabel}</span>
          {PRESET_COLORS.map(c => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              style={{
                width: 22, height: 22, borderRadius: '50%', background: c,
                border: 'none', cursor: 'pointer', flexShrink: 0,
                boxShadow: color === c ? `0 0 0 2px var(--aurora-panel), 0 0 0 4px ${c}` : 'none',
                transition: 'box-shadow 0.15s',
              }}
            />
          ))}
        </div>

        <div>
          {editing?.hasFixedExpenses && !sharedFlag && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontSize: 13, color: autoLimit ? 'var(--aurora-violet-text)' : 'var(--aurora-lo)', fontWeight: 600, fontFamily: "'Manrope', sans-serif" }}>
                {t.expenses.categories.autoLimit}
              </span>
              <button
                type="button"
                onClick={() => setAutoLimit(v => !v)}
                style={{
                  width: 38, height: 22, borderRadius: 11, border: 'none', cursor: 'pointer',
                  background: autoLimit ? 'var(--aurora-fill)' : 'var(--toggle-inactive)',
                  position: 'relative', transition: 'background 0.2s', flexShrink: 0,
                }}
                aria-label={t.expenses.categories.autoLimit}
              >
                <span style={{
                  position: 'absolute', top: 3, left: autoLimit ? 19 : 3,
                  width: 16, height: 16, borderRadius: '50%', background: autoLimit ? 'var(--aurora-on-fill)' : 'white',
                  transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
                }} />
              </button>
            </div>
          )}
          {editingSharedFixed ? (
            <>
            <div style={{
              padding: '10px 14px', borderRadius: 12,
              background: 'color-mix(in srgb, var(--aurora-violet) 8%, transparent)', border: '1px solid color-mix(in srgb, var(--aurora-violet) 20%, transparent)',
              fontSize: 13, color: 'var(--aurora-violet-text)', fontFamily: "'Manrope', sans-serif", lineHeight: 1.4,
            }}>
              <div style={{ fontWeight: 600 }}>
                {t.expenses.categories.sharedFixedComputed
                  .replace('{amount}', formatAmount(sharedLimitFor(editingSharedFixed.fixedTotal, parseReserve(limitReserve))))
                  .replace('{fixed}', formatAmount(editingSharedFixed.fixedTotal))
                  .replace('{reserve}', formatAmount(parseReserve(limitReserve)))}
              </div>
            </div>
            <div style={{ height: 8 }} />
            <FormField label={t.expenses.categories.limitReserveLabel}>
              <AmountInput placeholder="0" value={limitReserve} onValueChange={setLimitReserve} style={formInput} />
            </FormField>
            </>
          ) : editing?.hasFixedExpenses && autoLimit && !sharedFlag ? (
            <>
            <div style={{
              padding: '10px 14px', borderRadius: 12,
              background: 'color-mix(in srgb, var(--aurora-violet) 8%, transparent)', border: '1px solid color-mix(in srgb, var(--aurora-violet) 20%, transparent)',
              fontSize: 13, color: 'var(--aurora-violet-text)', fontFamily: "'Manrope', sans-serif", lineHeight: 1.4,
            }}>
              {editing?.budgetLimit != null && editing.budgetLimit > 0
                ? t.expenses.categories.autoLimitComputed.replace('{amount}', String(editing.budgetLimit))
                : t.expenses.categories.autoLimitDesc}
            </div>
            <div style={{ height: 8 }} />
            <FormField label={t.expenses.categories.limitReserveLabel}>
              <AmountInput placeholder="0" value={limitReserve} onValueChange={setLimitReserve} style={formInput} />
            </FormField>
            </>
          ) : (
            <FormField label={sharedFlag ? t.expenses.categories.sharedMonthlyLimit : t.expenses.categories.limitLabel}>
              <AmountInput placeholder={t.expenses.categories.limitOptional} value={budgetLimit} onValueChange={setBudgetLimit} style={formInput} />
            </FormField>
          )}
        </div>

        {sharingOn && editing && catType === 'expense' && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, color: sharedFlag ? 'var(--aurora-violet-text)' : 'var(--aurora-lo)', fontWeight: 600, fontFamily: "'Manrope', sans-serif" }}>
                <Users size={15} aria-hidden /> {t.expenses.categories.sharedLabel}
              </span>
              <button
                type="button"
                onClick={() => setSharedFlag(v => !v)}
                style={{
                  width: 38, height: 22, borderRadius: 11, border: 'none', cursor: 'pointer',
                  background: sharedFlag ? 'var(--aurora-fill)' : 'var(--toggle-inactive)',
                  position: 'relative', transition: 'background 0.2s', flexShrink: 0,
                }}
                aria-label={t.expenses.categories.sharedLabel}
              >
                <span style={{
                  position: 'absolute', top: 3, left: sharedFlag ? 19 : 3,
                  width: 16, height: 16, borderRadius: '50%', background: sharedFlag ? 'var(--aurora-on-fill)' : 'white',
                  transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
                }} />
              </button>
            </div>
            {/* The box above already says how the common limit adds up */}
            {!editingSharedFixed && <p style={{ fontSize: 13, color: 'var(--aurora-faint)', fontFamily: "'Manrope', sans-serif", lineHeight: 1.4, margin: '6px 0 0' }}>
              {/* The rule with fixed payments only where the category has some */}
              {sharedFlag || !editing.hasFixedExpenses ? t.expenses.categories.sharedLimitHint : t.expenses.categories.sharedDesc}
            </p>}
          </div>
        )}
      </CompactModal>

      {/* Auto-limit overwrite warning */}
      {autoLimitWarning && (
        <div className="dlg-overlay fade-in" style={{ zIndex: 1100 }} onClick={() => setAutoLimitWarning(false)}>
          <div ref={autoLimitModalRef} {...autoLimitModalProps} className="dlg dlg-in" style={{ maxWidth: 380 }} onClick={e => e.stopPropagation()}>
            <DialogHeader title={t.expenses.overrideLimitTitle} titleId={autoLimitModalTitleId} onClose={() => setAutoLimitWarning(false)} />
            <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-lo)', lineHeight: 1.5, margin: '0 0 18px' }}>
              {t.expenses.overrideLimitManual} <strong style={{ color: 'var(--aurora-hi)' }}>{formatAmount(Number(editing?.budgetLimit ?? 0))}</strong>.
              {t.expenses.overrideLimitQuestion}
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                onClick={() => { setAutoLimitWarning(false); void saveGuard.run(() => doSave(false)) }}
                style={{ flex: 1, height: 44, borderRadius: 14, background: 'var(--aurora-glass)', color: 'var(--aurora-lo)', fontSize: 13, fontWeight: 600, border: '1px solid transparent', cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}
              >
                {t.expenses.overrideLimitKeep}
              </button>
              <button
                type="button"
                onClick={() => { setAutoLimitWarning(false); void saveGuard.run(() => doSave()) }}
                style={{ flex: 1, height: 44, borderRadius: 14, background: 'var(--aurora-fill)', fontSize: 13, fontWeight: 700, color: 'var(--aurora-on-fill)', border: 'none', cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}
              >
                {t.expenses.overrideLimitReplace}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deleteId !== null}
        message={t.expenses.categories.removeMessage}
        onConfirm={() => { if (deleteId !== null) handleDelete(deleteId) }}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  )
}
