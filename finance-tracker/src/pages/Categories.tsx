import { useState, useMemo, useEffect, useCallback } from 'react'
import type { Page } from '../App'
import { TagsSection } from '../components/TagsSection'
import { usePageAdd } from '../hooks/usePageAdd'
import { useModalA11y } from '../hooks/useModalA11y'
import { Trash2, Tag, GripVertical, Users } from 'lucide-react'
import { EmptyStateAction } from '../components/EmptyStateAction'
import {
  DndContext,
  closestCenter,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  verticalListSortingStrategy,
  rectSortingStrategy,
  useSortable,
  arrayMove,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useSaveFeedback } from '../hooks/useSaveFeedback'
import { useSubmitGuard } from '../hooks/useSubmitGuard'
import { CompactModal } from '../components/CompactModal'
import { BulkBar } from '../components/BulkBar'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { SwipeableRow } from '../components/SwipeableRow'
import { GlassCard } from '../components/GlassCard'
import { ListSkeleton, QueryError } from '../components/QueryState'
import { HeroCard } from '../components/HeroCard'
import { CATEGORY_ICON_MAP } from '../utils/categoryIcons'
import { useCategories } from '../hooks/useCategories'
import { useVariableExpenses } from '../hooks/useVariableExpenses'
import { useFixedExpenses, isFixedExpenseDue } from '../hooks/useFixedExpenses'
import { useFormatters } from '../hooks/useFormatters'
import { useBudgetStatus } from '../hooks/useBudgetStatus'
import { useCountUp } from '../hooks/useCountUp'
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
import { budgetLevel, budgetSeverity, compareBudget, limitIsFixedOnly, BUDGET_LEVEL_COLOR } from '../utils/budgetLevel'
import { useHousehold } from '../hooks/useHousehold'
import { CategoryBudget } from '../components/CategoryBudget'
import type { MemberShare } from '../components/CategoryBudget'

const selectBtnStyle = (active: boolean): React.CSSProperties => ({
  padding: '7px 14px', borderRadius: 12, fontSize: 12.5, fontWeight: 600, cursor: 'pointer',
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

// "fixné X + variabilné Y" for auto-limit categories that reserve room for variable spending
// (and shared ones whose limit is the household's fixed expenses plus a common reserve)
function limitBreakdown(cat: Category, formatAmount: (n: number) => string, t: ReturnType<typeof useTranslation>['t']): string {
  const shared = sharedFixedLimit(cat)
  if (shared) {
    if (!shared.reserve) return ''
    return t.expenses.categories.limitBreakdown.replace('{fixed}', formatAmount(shared.fixedTotal)).replace('{reserve}', formatAmount(shared.reserve))
  }
  if (!cat.autoLimit || !cat.limitReserve || cat.budgetLimit == null) return ''
  const fixed = Math.max(0, cat.budgetLimit - cat.limitReserve)
  return t.expenses.categories.limitBreakdown.replace('{fixed}', formatAmount(fixed)).replace('{reserve}', formatAmount(cat.limitReserve))
}

type BudgetStatus = { categoryId: string; spent: number; percentage: number; limit: number }


/** Name row + limit line shared by every card layout. */
function CategoryTitle({ cat, formatAmount, t, size }: Pick<CardProps, 'cat' | 'formatAmount' | 't'> & { size: number }) {
  const breakdown = limitBreakdown(cat, formatAmount, t)
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
        <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: size, fontWeight: 600, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cat.name}</span>
        {cat.shared && (
          <span title={t.expenses.categories.sharedBadge} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, flexShrink: 0, fontFamily: "'Manrope', sans-serif", fontSize: 10.5, fontWeight: 700, color: 'var(--aurora-lo)', background: 'var(--aurora-glass)', border: '1px solid transparent', padding: '1px 6px', borderRadius: 99 }}>
            <Users size={10} aria-hidden />{t.expenses.categories.sharedBadge}
          </span>
        )}
      </div>
      {cat.budgetLimit != null
        // The fixed / variable split of an auto limit moved to the tooltip: on three
        // lines it made those cards taller than their neighbours
        ? <div title={breakdown || undefined} style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.expenses.categories.limitShort.replace('{amount}', formatAmount(cat.budgetLimit))}{breakdown ? ' ⓘ' : ''}</div>
        : cat.autoLimit
          ? <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-violet-text)', marginTop: 2 }}>⚡ {t.expenses.categories.autoLimit}</div>
          : <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', marginTop: 2 }}>{cat.type === 'income' ? t.expenses.categories.typeIncome : t.expenses.categories.noLimit}</div>
      }
    </div>
  )
}

interface CardProps {
  cat: Category
  status: BudgetStatus | undefined
  /** Shared category only: what the whole family spent in it. */
  familyStatus?: BudgetStatus
  /** Shared category only: who spent how much of it. */
  split?: MemberShare[]
  formatAmount: (n: number) => string
  t: ReturnType<typeof useTranslation>['t']
  onEdit: (cat: Category) => void
  onDelete: (id: string) => void
  isSwipeOpen?: boolean
  onSwipeOpen?: () => void
  severity?: 'red' | 'warning' | null
  selected?: boolean
}

function SortableGridCard({ cat, status, familyStatus, split, formatAmount, t, onEdit, severity, selected }: CardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: cat.id! })

  return (
    <div
      ref={setNodeRef}
      data-cat-id={cat.id}
      {...attributes}
      onClick={() => onEdit(cat)}
      style={{
        background: severity ? `color-mix(in srgb, var(--aurora-${severity === 'red' ? 'rose' : 'amber'}) 10%, var(--aurora-glass))` : 'var(--aurora-glass)',
        border: severity ? `1px solid color-mix(in srgb, var(--aurora-${severity === 'red' ? 'rose' : 'amber'}) 35%, var(--aurora-gline))` : '1px solid transparent',
        borderRadius: 20, padding: 16,
        backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)',
        cursor: isDragging ? 'grabbing' : 'pointer',
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
        outline: selected ? '2px solid var(--aurora-violet)' : 'none', outlineOffset: -1,
        boxShadow: isDragging ? '0 0 0 2px color-mix(in srgb, var(--aurora-violet) 30%, transparent)' : 'none',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <div style={{ width: 44, height: 44, borderRadius: 14, background: cat.color + '25', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          {(() => { const Icon = CATEGORY_ICON_MAP[cat.icon ?? ''] ?? Tag; return <Icon size={20} color={cat.color} strokeWidth={1.8} /> })()}
        </div>
        <CategoryTitle cat={cat} formatAmount={formatAmount} t={t} size={14} />
        <div
          {...listeners}
          style={{ color: 'var(--aurora-faint)', cursor: isDragging ? 'grabbing' : 'grab', display: 'flex', alignItems: 'center', padding: '0 2px', flexShrink: 0 }}
          onClick={e => e.stopPropagation()}
        >
          <GripVertical size={16} />
        </div>
      </div>
      <CategoryBudget cat={cat} status={status} familyStatus={familyStatus} split={split} />
      {/* No limit: still say what went through the category this month */}
      {cat.budgetLimit == null && status && status.spent > 0 && (
        <>
          <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 18, fontWeight: 700, color: 'var(--aurora-expense)', marginBottom: 8 }}>
            {formatAmount(status.spent)}
          </div>
          <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)' }}>{t.expenses.categories.spent}</div>
        </>
      )}
    </div>
  )
}

function SortableListCard(props: CardProps) {
  const { cat, status, familyStatus, split, formatAmount, t, onEdit, severity, selected } = props
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: cat.id! })

  return (
    <div
      ref={setNodeRef}
      data-cat-id={cat.id}
      {...attributes}
      onClick={() => onEdit(cat)}
      style={{
        background: severity ? `color-mix(in srgb, var(--aurora-${severity === 'red' ? 'rose' : 'amber'}) 10%, var(--aurora-glass))` : 'var(--aurora-glass)',
        border: severity ? `1px solid color-mix(in srgb, var(--aurora-${severity === 'red' ? 'rose' : 'amber'}) 35%, var(--aurora-gline))` : '1px solid transparent',
        borderRadius: 18, padding: '12px 16px',
        backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)',
        cursor: isDragging ? 'grabbing' : 'pointer',
        transform: CSS.Transform.toString(transform),
        transition,
        display: 'flex', alignItems: 'center', gap: 12,
        opacity: isDragging ? 0.4 : 1,
        outline: selected ? '2px solid var(--aurora-violet)' : 'none', outlineOffset: -1,
        boxShadow: isDragging ? '0 0 0 2px color-mix(in srgb, var(--aurora-violet) 30%, transparent)' : undefined,
      }}
    >
      <div
        {...listeners}
        style={{ color: 'var(--aurora-faint)', cursor: isDragging ? 'grabbing' : 'grab', flexShrink: 0, display: 'flex' }}
        onClick={e => e.stopPropagation()}
      >
        <GripVertical size={15} />
      </div>
      <div style={{ width: 36, height: 36, borderRadius: 12, background: cat.color + '25', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        {(() => { const Icon = CATEGORY_ICON_MAP[cat.icon ?? ''] ?? Tag; return <Icon size={16} color={cat.color} strokeWidth={1.8} /> })()}
      </div>
      <CategoryTitle cat={cat} formatAmount={formatAmount} t={t} size={13} />
      {cat.budgetLimit != null && (
        <div style={{ width: 240, flexShrink: 0 }}>
          <CategoryBudget cat={cat} status={status} familyStatus={familyStatus} split={split} compact />
        </div>
      )}
      {cat.budgetLimit == null && status && status.spent > 0 && (
        <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 13, fontWeight: 700, color: 'var(--aurora-expense)', flexShrink: 0 }}>{formatAmount(status.spent)}</span>
      )}
    </div>
  )
}

function SortableMobileCard({ cat, status, familyStatus, split, formatAmount, t, onEdit, onDelete, isSwipeOpen, onSwipeOpen, severity, selected }: CardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: cat.id! })

  const outerTransform = [
    CSS.Transform.toString(transform),
    isDragging ? 'scale(1.03)' : '',
  ].filter(Boolean).join(' ') || undefined

  return (
    <div
      ref={setNodeRef}
      data-cat-id={cat.id}
      {...attributes}
      style={{
        transform: outerTransform, transition,
        opacity: isDragging ? 0.85 : 1,
        outline: selected ? '2px solid var(--aurora-violet)' : 'none', outlineOffset: -1, borderRadius: 18,
        boxShadow: isDragging ? '0 0 0 4px color-mix(in srgb, var(--aurora-violet) 30%, transparent), 0 8px 24px color-mix(in srgb, var(--aurora-violet) 20%, transparent)' : undefined,
      }}
    >
      <SwipeableRow onDelete={() => onDelete(cat.id!)} isOpen={isDragging ? false : isSwipeOpen} onOpen={onSwipeOpen}>
        <div
          onClick={() => onEdit(cat)}
          style={{
            background: severity ? `color-mix(in srgb, var(--aurora-${severity === 'red' ? 'rose' : 'amber'}) 10%, var(--aurora-glass))` : 'var(--aurora-glass)',
            border: isDragging ? '2px solid var(--aurora-violet)' : severity ? `1px solid color-mix(in srgb, var(--aurora-${severity === 'red' ? 'rose' : 'amber'}) 35%, var(--aurora-gline))` : '1px solid transparent',
            borderRadius: 18, padding: '12px 14px',
            backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)',
            display: 'flex', flexDirection: 'column', gap: 8,
            userSelect: 'none',
            WebkitUserSelect: 'none' as React.CSSProperties['WebkitUserSelect'],
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: 12, background: cat.color + '25', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              {(() => { const Icon = CATEGORY_ICON_MAP[cat.icon ?? ''] ?? Tag; return <Icon size={16} color={cat.color} strokeWidth={1.8} /> })()}
            </div>
            <CategoryTitle cat={cat} formatAmount={formatAmount} t={t} size={13} />
            <div
              {...listeners}
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              style={{ width: 28, height: 28, borderRadius: 8, background: 'var(--aurora-glass)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, cursor: 'grab', touchAction: 'none' }}
            >
              <GripVertical size={14} color="var(--aurora-faint)" />
            </div>
          </div>
          <CategoryBudget cat={cat} status={status} familyStatus={familyStatus} split={split} compact />
          {cat.budgetLimit == null && status && status.spent > 0 && (
            <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 12, fontWeight: 700, color: 'var(--aurora-expense)' }}>{formatAmount(status.spent)}</span>
          )}
        </div>
      </SwipeableRow>
    </div>
  )
}

/** Phone list view: one ~56 px row per category, so a long list fits on a screen or two. */
function SortableMobileRow({ cat, status, familyStatus, split, formatAmount, t, onEdit, onDelete, isSwipeOpen, onSwipeOpen, severity, selected }: CardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: cat.id! })
  const family = cat.shared && familyStatus && split && split.length > 0 ? familyStatus : undefined
  const st = family ?? status
  const spent = st?.spent ?? 0
  const hasLimit = cat.budgetLimit != null && !!st && st.limit > 0
  const level = hasLimit ? budgetLevel(st!.spent, st!.limit, limitIsFixedOnly(cat)) : 'ok'
  const scale = hasLimit ? Math.max(st!.spent, st!.limit) : 1
  const value = cat.type === 'income'
    ? t.expenses.categories.typeIncome
    : hasLimit
      ? `${formatAmount(spent)} / ${formatAmount(st!.limit)}`
      : spent > 0 ? formatAmount(spent) : t.expenses.categories.noLimit
  return (
    <div
      ref={setNodeRef}
      data-cat-id={cat.id}
      {...attributes}
      style={{
        transform: CSS.Transform.toString(transform), transition,
        opacity: isDragging ? 0.85 : 1,
        outline: selected ? '2px solid var(--aurora-violet)' : 'none', outlineOffset: -2,
        position: 'relative', zIndex: isDragging ? 2 : undefined,
      }}
    >
      <SwipeableRow radius={0} onDelete={() => onDelete(cat.id!)} isOpen={isDragging ? false : isSwipeOpen} onOpen={onSwipeOpen}>
        <div
          onClick={() => onEdit(cat)}
          style={{
            display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px 9px 12px',
            background: severity ? `color-mix(in srgb, var(--aurora-${severity === 'red' ? 'rose' : 'amber'}) 10%, transparent)` : 'transparent',
            userSelect: 'none', WebkitUserSelect: 'none' as React.CSSProperties['WebkitUserSelect'],
          }}
        >
          <div style={{ width: 32, height: 32, borderRadius: 10, background: cat.color + '25', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            {(() => { const Icon = CATEGORY_ICON_MAP[cat.icon ?? ''] ?? Tag; return <Icon size={15} color={cat.color} strokeWidth={1.8} /> })()}
          </div>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
              <span style={{ flex: 1, minWidth: 0, fontFamily: "'Manrope', sans-serif", fontSize: 13.5, fontWeight: 600, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {cat.name}{cat.shared && <Users size={11} color="var(--aurora-faint)" aria-label={t.expenses.categories.sharedBadge} style={{ marginLeft: 5, verticalAlign: '-1px' }} />}
              </span>
              <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 12.5, fontWeight: 600, color: level === 'over' ? BUDGET_LEVEL_COLOR.over : 'var(--aurora-lo)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{value}</span>
            </div>
            {cat.type !== 'income' && (
              <div style={{ height: 4, borderRadius: 3, background: 'var(--aurora-gline)', overflow: 'hidden' }}>
                {hasLimit && <div style={{ height: '100%', width: `${Math.min(100, (spent / scale) * 100)}%`, background: BUDGET_LEVEL_COLOR[level], borderRadius: 3 }} />}
              </div>
            )}
          </div>
          <div
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            aria-label={t.common.reorder}
            style={{ width: 28, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, cursor: 'grab', touchAction: 'none' }}
          >
            <GripVertical size={14} color="var(--aurora-faint)" />
          </div>
        </div>
      </SwipeableRow>
    </div>
  )
}

export function CategoriesPage({ showToast, onNavigate }: { showToast: (msg: string) => void; onNavigate?: (page: Page) => void }) {
  const { categories, isLoading: listLoading, isError: listError, refetch: listRetry, addCategory, updateCategory, deleteCategory, reload } = useCategories()
  const listFailed = listError && categories.length === 0
  const { formatAmount, formatAmountParts } = useFormatters()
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
  const { variableExpenses: familyVariable } = useVariableExpenses(now.getMonth() + 1, now.getFullYear(), 'family')
  const { fixedExpenses: familyFixed } = useFixedExpenses(now.getMonth() + 1, now.getFullYear(), 'family')

  // Deep link from the Variabilné budget panel: scroll to the category and flash it
  useEffect(() => {
    if (listLoading || categories.length === 0) return
    let id: string | null = null
    try { id = sessionStorage.getItem('finvu_focus_category') } catch { /* private mode */ }
    if (!id) return
    const timer = window.setTimeout(() => {
      try { sessionStorage.removeItem('finvu_focus_category') } catch { /* private mode */ }
      const el = Array.from(document.querySelectorAll<HTMLElement>(`[data-cat-id="${id}"]`)).find(e => e.offsetParent !== null)
      if (!el) return
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      el.animate([{ boxShadow: '0 0 0 3px var(--aurora-violet)' }, { boxShadow: '0 0 0 3px transparent' }], { duration: 1800, easing: 'ease-out' })
    }, 250)
    return () => window.clearTimeout(timer)
  }, [listLoading, categories.length])

  // The cards list your own spending, like the Variabilné / Fixné tabs. A shared
  // category's limit is common, so it also gets a family line: what the whole
  // family spent in it (the same figure the Dashboard shows in the family view).
  const budgetStatuses = useBudgetStatus({ categories, variableExpenses, fixedExpenses, month: now.getMonth() + 1, year: now.getFullYear() })
  const sharedCategories = useMemo(() => (sharingOn ? categories.filter(c => c.shared) : []), [sharingOn, categories])
  const familyStatuses = useBudgetStatus({ categories: sharedCategories, variableExpenses: familyVariable, fixedExpenses: familyFixed, month: now.getMonth() + 1, year: now.getFullYear(), family: true })

  // Who spent how much in each shared category this month (rows paired by
  // category name like the family statuses; a row without an owner is the user's).
  const { members } = useHousehold()
  const familySplit = useMemo(() => {
    const key = (n?: string | null) => (n ?? '').trim().toLowerCase()
    const byCat = new Map<string, Map<string, number>>()
    const add = (cat: string | null | undefined, owner: string, amount: number) => {
      const k = key(cat)
      const m = byCat.get(k) ?? new Map<string, number>()
      m.set(owner, (m.get(owner) ?? 0) + amount)
      byCat.set(k, m)
    }
    const me = user?.id ?? ''
    for (const v of familyVariable) add(v.categoryName, v.created_by ?? me, v.amount)
    for (const f of familyFixed) {
      if (isFixedExpenseDue(f.dayOfMonth, now.getMonth() + 1, now.getFullYear(), new Date())) add(f.categoryName, f.ownerId ?? me, f.amount)
    }
    const palette = ['#C084FC', '#34D399', '#FBBF24', '#F472B6']
    const people = [...members].sort((a, b) => Number(b.id === me) - Number(a.id === me))
    return (cat: Category): MemberShare[] => {
      const m = byCat.get(key(cat.name))
      return people.map((p, i) => ({
        id: p.id, name: p.name, me: p.id === me, amount: m?.get(p.id) ?? 0,
        color: p.id === me ? '#60A5FA' : palette[(i - 1 + palette.length) % palette.length],
      }))
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `now` is today; the lists carry the month
  }, [familyVariable, familyFixed, members, user?.id])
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

  // Single most urgent over/near-budget category gets a tinted card — everything else stays neutral
  const levelOfStatus = useCallback((b: BudgetStatus) => budgetLevel(b.spent, b.limit, limitIsFixedOnly(categories.find(c => c.id === b.categoryId))), [categories])
  const worstBudgetStatus = useMemo(() =>
    [...heroStatuses].filter(b => b.limit > 0).sort(compareBudget(levelOfStatus))[0],
  [heroStatuses, levelOfStatus])
  const urgentSeverity = worstBudgetStatus ? budgetSeverity([levelOfStatus(worstBudgetStatus)]) : null
  const urgentCategoryId = urgentSeverity ? worstBudgetStatus!.categoryId : null

  const [sheetOpen, setSheetOpen] = useState(false)
  const [editing, setEditing] = useState<Category | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null)
  const [view, setView] = useState<'grid' | 'list'>('grid')
  // Phone: compact rows by default, cards on request (remembered on this device)
  const [mobileView, setMobileView] = useState<'grid' | 'list'>(() => {
    try { return localStorage.getItem('finvu_categories_mobile_view') === 'grid' ? 'grid' : 'list' } catch { return 'list' }
  })
  const pickMobileView = (v: 'grid' | 'list') => {
    setMobileView(v)
    try { localStorage.setItem('finvu_categories_mobile_view', v) } catch { /* private mode */ }
  }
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
  // Budgets first, income categories (no limit, no bar) in their own group after them
  const groupedCategories = useMemo(() => [
    ...sortedCategories.filter(c => c.type !== 'income'),
    ...sortedCategories.filter(c => c.type === 'income'),
  ], [sortedCategories])
  const firstIncomeId = groupedCategories.find(c => c.type === 'income')?.id
  const groupHeading: React.CSSProperties = { gridColumn: '1 / -1', margin: '10px 0 0', fontFamily: "'Manrope', sans-serif", fontSize: 12.5, fontWeight: 700, color: 'var(--aurora-lo)' }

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

  function cardClick(cat: Category) {
    if (!selectMode) { openEdit(cat); return }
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
  usePageAdd(() => { if (!sheetOpen && deleteId === null && !selectMode) openAdd() })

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
  const heroOverallPct = heroTotalLimit > 0 ? Math.round(heroTotalSpent / heroTotalLimit * 100) : 0
  const heroNearLimitCount = heroStatuses.filter(b => levelOfStatus(b) === 'near').length
  // Once something is actually over, say so (and count only those) instead of "near limit"
  const heroOverLimitCount = heroStatuses.filter(b => levelOfStatus(b) === 'over').length
  const heroCatCount = categories.length
  const heroLevel = budgetLevel(heroTotalSpent, heroTotalLimit)
  const heroBarColor = heroLevel === 'ok' ? 'var(--aurora-violet)' : BUDGET_LEVEL_COLOR[heroLevel]
  const animatedHeroSpent = useCountUp(heroTotalSpent, 800)

  // Mriežka / Zoznam switch (desktop: grid or rows; phone: cards or compact rows)
  const viewToggle = (current: 'grid' | 'list', set: (v: 'grid' | 'list') => void) => (
                <div style={{display:'inline-flex',background:'var(--aurora-glass)',border:'1px solid transparent',borderRadius:14,padding:3,gap:2}}>
                  {(['grid','list'] as const).map(v => (
                    <button key={v} onClick={() => set(v)} aria-pressed={current === v} style={{
                      display:'inline-flex',alignItems:'center',gap:6,padding:'7px 14px',
                      borderRadius:10,fontSize:12.5,fontWeight:600,border:'none',cursor:'pointer',
                      fontFamily: "'Manrope', sans-serif",
                      transition:'all 0.15s',background:current===v?'linear-gradient(135deg,var(--aurora-violet),var(--aurora-fuchsia))':'transparent',
                      color:current===v?'#fff':'var(--aurora-lo)',
                    }}>
                      {v === 'grid' ? (
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
                      ) : (
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
                      )}
                      {v === 'grid' ? t.expenses.categories.viewGrid : t.expenses.categories.viewList}
                    </button>
                  ))}
                </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, overflowY: 'auto' }}>

      <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden' }}>

        <div style={{ flex: 1, overflowY: 'auto', touchAction: 'pan-y', padding: `20px calc(20px + var(--page-inset, 0px))`, display: 'flex', flexDirection: 'column', gap: 8 }}>

          {/* Hero wallet card */}
          <HeroCard variant="neutral" compact>
            <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-hi)', fontWeight: 600, marginBottom: 6 }}>
              {t.expenses.categories.title} · {t.expenses.activeCount.replace('{n}', String(heroCatCount))}
            </div>
            {/* The bar below already shows how much of the limit is used; the
                "38 % z 3 778,86 €" chip beside the amount repeated the tiles */}
            <div className="hero-split">
            <div>
            <div style={{ display: 'flex', alignItems: 'baseline' }}>
              <span style={{
                fontFamily: "'Outfit', sans-serif", fontWeight: 800, fontSize: 'clamp(34px, 9vw, 44px)', lineHeight: 1,
                background: 'linear-gradient(120deg, var(--aurora-hi), var(--aurora-violet))',
                WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent',
              }}>
                {formatAmountParts(animatedHeroSpent).main}
              </span>
              <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 22, fontWeight: 700, color: 'var(--aurora-hi)' }}>
                {formatAmountParts(animatedHeroSpent).rest}
              </span>
            </div>
            {/* Says what the big number is: spent this month in categories that have a limit */}
            <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-lo)', marginTop: 6 }}>
              {t.expenses.categories.spentFromBudget} · {t.dashboard.budgetThisMonth}
            </div>
            </div>
            {/* Phone: the bar between the amount and the numbers; desktop: under the whole row (H1) */}
            {heroTotalLimit > 0 && (
              <div className="lg:hidden" style={{ height: 8, borderRadius: 99, background: 'var(--aurora-gline)', overflow: 'hidden', marginTop: 12 }}>
                <div style={{ height: '100%', width: `${Math.min(heroOverallPct, 100)}%`, background: heroBarColor, borderRadius: 99, transition: 'width 1s cubic-bezier(0.4,0,0.2,1)' }} />
              </div>
            )}
            <div className="hero-stats" style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <div style={{ background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 16, padding: '8px 12px', flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-hi)', fontWeight: 600, marginBottom: 4 }}>{t.expenses.categories.totalLimit}</div>
                <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 13, fontWeight: 700, color: 'var(--aurora-hi)' }}>{formatAmount(heroTotalLimit)}</div>
              </div>
              <div style={{ background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 16, padding: '8px 12px', flex: 1, minWidth: 0 }}>
                {/* Past the total limit say by how much, not "Zostáva 0,00 €" */}
                <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-hi)', fontWeight: 600, marginBottom: 4 }}>{heroTotalSpent > heroTotalLimit ? t.expenses.categories.overLimit : t.expenses.categories.remaining}</div>
                <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 13, fontWeight: 700, color: heroTotalSpent > heroTotalLimit ? 'var(--aurora-rose)' : 'var(--aurora-hi)' }}>{heroTotalSpent > heroTotalLimit ? `+${formatAmount(heroTotalSpent - heroTotalLimit)}` : formatAmount(heroTotalLimit - heroTotalSpent)}</div>
              </div>
              <div style={{ background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 16, padding: '8px 12px', flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-hi)', fontWeight: 600, marginBottom: 4 }}>{heroOverLimitCount > 0 ? t.expenses.categories.overLimit : t.expenses.categories.nearLimit}</div>
                <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: heroOverLimitCount > 0 ? 'var(--aurora-rose)' : heroNearLimitCount > 0 ? 'var(--aurora-amber)' : 'var(--aurora-hi)' }}>{heroOverLimitCount === 1 ? `1 · ${heroStatuses.find(b => levelOfStatus(b) === 'over')?.categoryName ?? ''}` : heroOverLimitCount > 0 ? heroOverLimitCount : heroNearLimitCount}</div>
              </div>
            </div>
            </div>
            {heroTotalLimit > 0 && (
              <div className="hidden lg:block" style={{ height: 8, borderRadius: 99, background: 'var(--aurora-gline)', overflow: 'hidden', marginTop: 14 }}>
                <div style={{ height: '100%', width: `${Math.min(heroOverallPct, 100)}%`, background: heroBarColor, borderRadius: 99, transition: 'width 1s cubic-bezier(0.4,0,0.2,1)' }} />
              </div>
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
              {/* View toggle + select — phone */}
              <div className="flex lg:hidden" style={{ alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 8 }}>
                {viewToggle(mobileView, pickMobileView)}
                {!selectMode && <button onClick={() => setSelectMode(true)} style={selectBtnStyle(false)}>{t.expenses.categories.selectMode}</button>}
              </div>

              {/* View toggle + select — desktop */}
              <div className="hidden lg:flex" style={{alignItems:'center',gap:10, marginTop: 8}}>
                {viewToggle(view, setView)}
                {!selectMode && (
                  <>
                      <button onClick={() => setSelectMode(true)} style={selectBtnStyle(false)}>{t.expenses.categories.selectMode}</button>
                  </>
                )}
              </div>

              {/* Desktop — dnd-kit sortable */}
              <div className="hidden lg:block">
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleDragEnd}
                >
                  <SortableContext
                    items={groupedCategories.map(c => c.id!)}
                    strategy={view === 'list' ? verticalListSortingStrategy : rectSortingStrategy}
                  >
                    <div style={{
                      display: view === 'grid' ? 'grid' : 'flex',
                      gridTemplateColumns: view === 'grid' ? 'repeat(auto-fill, minmax(min(100%, 250px), 1fr))' : undefined,
                      flexDirection: view === 'list' ? 'column' : undefined,
                      gap: 12,
                    }}>
                      {groupedCategories.map(cat => {
                        const status = cardStatuses.find(b => b.categoryId === cat.id)
                        const familyStatus = familyStatuses.find(b => b.categoryId === cat.id)
                        const severity = cat.id === urgentCategoryId ? urgentSeverity : null
                        const split = cat.shared ? familySplit(cat) : undefined
                        const card = view === 'list'
                          ? <SortableListCard key={cat.id} cat={cat} status={status} familyStatus={familyStatus} split={split} formatAmount={formatAmount} t={t} onEdit={cardClick} onDelete={id => setDeleteId(id)} severity={severity} selected={selectedIds.has(cat.id!)} />
                          : <SortableGridCard key={cat.id} cat={cat} status={status} familyStatus={familyStatus} split={split} formatAmount={formatAmount} t={t} onEdit={cardClick} onDelete={id => setDeleteId(id)} severity={severity} selected={selectedIds.has(cat.id!)} />
                        return cat.id === firstIncomeId
                          ? [<p key="income-group" style={groupHeading}>{t.expenses.categories.incomeGroup}</p>, card]
                          : card
                      })}
                    </div>
                  </SortableContext>
                </DndContext>
              </div>

              {/* Mobile list with drag & drop */}
              <div className="lg:hidden">
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleDragEnd}
                >
                  <SortableContext
                    items={groupedCategories.map(c => c.id!)}
                    strategy={verticalListSortingStrategy}
                  >
                    <div className={mobileView === 'list' ? 'dense-card' : undefined} style={mobileView === 'list' ? undefined : { display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {groupedCategories.map(cat => {
                        const status = cardStatuses.find(b => b.categoryId === cat.id)
                        const familyStatus = familyStatuses.find(b => b.categoryId === cat.id)
                        const severity = cat.id === urgentCategoryId ? urgentSeverity : null
                        const Item = mobileView === 'list' ? SortableMobileRow : SortableMobileCard
                        const card = <Item key={cat.id} cat={cat} status={status} familyStatus={familyStatus} split={cat.shared ? familySplit(cat) : undefined} formatAmount={formatAmount} t={t} onEdit={cardClick} onDelete={(id) => setDeleteId(id)} selected={selectedIds.has(cat.id!)} isSwipeOpen={openSwipeId === cat.id} onSwipeOpen={() => setOpenSwipeId(cat.id!)} severity={severity} />
                        return cat.id === firstIncomeId
                          ? [<p key="income-group" style={mobileView === 'list' ? { ...groupHeading, margin: 0, padding: '12px 12px 6px' } : groupHeading}>{t.expenses.categories.incomeGroup}</p>, card]
                          : card
                      })}
                    </div>
                  </SortableContext>
                </DndContext>
              </div>
            </>
          )}

          {/* Trips and projects across categories (N7) */}
          <TagsSection onNavigate={onNavigate} />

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
          total={categories.length}
          hint={t.expenses.categories.selectHint}
          countLabel={t.expenses.categories.selectedCount}
          selectAllLabel={t.common.selectAll}
          cancelLabel={t.common.cancel}
          onCancel={exitSelectMode}
          onSelectAll={() => setSelectedIds(new Set(categories.map(c => c.id!)))}
        >
          <button onClick={openBulk} disabled={selectedIds.size === 0} style={{ padding: '8px 16px', borderRadius: 12, border: 'none', cursor: selectedIds.size === 0 ? 'not-allowed' : 'pointer', opacity: selectedIds.size === 0 ? 0.5 : 1, fontWeight: 700, fontSize: 13, color: 'white', background: 'linear-gradient(135deg,var(--aurora-violet),var(--aurora-fuchsia))', fontFamily: "'Outfit', sans-serif" }}>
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
        <p style={{ fontSize: 12, color: 'var(--aurora-faint)', fontFamily: "'Manrope', sans-serif", margin: 0, lineHeight: 1.4 }}>{t.expenses.categories.bulkHint}</p>
        <AmountInput
          placeholder={`${t.expenses.categories.limitLabel} · ${t.expenses.categories.bulkLimitHint}`}
          value={bulkLimit}
          onValueChange={setBulkLimit}
          style={{ width: '100%', background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 14, padding: '11px 14px', color: 'var(--aurora-hi)', fontSize: 13, fontFamily: "'Manrope', sans-serif", outline: 'none', boxSizing: 'border-box' }}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, color: 'var(--aurora-faint)', fontWeight: 700, fontFamily: "'Manrope', sans-serif", marginRight: 2 }}>{t.expenses.categories.colorLabel}</span>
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
                {v === 'keep' ? t.expenses.categories.bulkSharedKeep : v === 'share' ? `👥 ${t.expenses.categories.bulkShare}` : t.expenses.categories.bulkUnshare}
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
        <input
          type="text"
          placeholder={t.expenses.categories.namePlaceholder}
          value={name}
          onChange={e => setName(e.target.value)}
          disabled={editing?.shared === true}
          style={{ width: '100%', background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 14, padding: '11px 14px', color: 'var(--aurora-hi)', fontSize: 13, fontFamily: "'Manrope', sans-serif", outline: 'none', boxSizing: 'border-box' }}
        />

        {!editing && (
          <div className="hidden lg:flex" style={{ gap: 8 }}>
            {(['expense', 'income'] as const).map(type => (
              <button
                key={type}
                type="button"
                onClick={() => setCatType(type)}
                style={{
                  flex: 1, padding: '9px 0', borderRadius: 12, fontSize: 12.5, fontWeight: 600, cursor: 'pointer',
                  fontFamily: "'Manrope', sans-serif", transition: 'all 0.15s',
                  background: catType === type ? (type === 'expense' ? '#EF444420' : '#10B98120') : 'var(--aurora-glass)',
                  color: catType === type ? (type === 'expense' ? '#EF4444' : '#10B981') : 'var(--aurora-lo)',
                  border: catType === type ? `1px solid ${type === 'expense' ? '#EF4444' : '#10B981'}40` : '1px solid var(--aurora-gline)',
                }}
              >
                {type === 'expense' ? t.expenses.categories.typeExpense : t.expenses.categories.typeIncome}
              </button>
            ))}
          </div>
        )}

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
          <span style={{ fontSize: 12, color: 'var(--aurora-faint)', fontWeight: 700, fontFamily: "'Manrope', sans-serif", marginRight: 2 }}>{t.expenses.categories.colorLabel}</span>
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
              <span style={{ fontSize: 12, color: autoLimit ? 'var(--aurora-violet-text)' : 'var(--aurora-lo)', fontWeight: 600, fontFamily: "'Manrope', sans-serif" }}>
                {t.expenses.categories.autoLimit}
              </span>
              <button
                type="button"
                onClick={() => setAutoLimit(v => !v)}
                style={{
                  width: 38, height: 22, borderRadius: 11, border: 'none', cursor: 'pointer',
                  background: autoLimit ? 'linear-gradient(135deg,var(--aurora-violet),var(--aurora-fuchsia))' : 'var(--aurora-glass)',
                  position: 'relative', transition: 'background 0.2s', flexShrink: 0,
                }}
                aria-label={t.expenses.categories.autoLimit}
              >
                <span style={{
                  position: 'absolute', top: 3, left: autoLimit ? 19 : 3,
                  width: 16, height: 16, borderRadius: '50%', background: 'white',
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
              fontSize: 12, color: 'var(--aurora-violet-text)', fontFamily: "'Manrope', sans-serif", lineHeight: 1.4,
            }}>
              <div style={{ fontWeight: 600 }}>
                👥 {t.expenses.categories.sharedFixedComputed
                  .replace('{amount}', formatAmount(sharedLimitFor(editingSharedFixed.fixedTotal, parseReserve(limitReserve))))
                  .replace('{fixed}', formatAmount(editingSharedFixed.fixedTotal))
                  .replace('{reserve}', formatAmount(parseReserve(limitReserve)))}
              </div>
              <div style={{ marginTop: 4, color: 'var(--aurora-lo)' }}>{t.expenses.categories.sharedFixedHint}</div>
            </div>
            <AmountInput
              placeholder={t.expenses.categories.limitReserveLabel}
              aria-label={t.expenses.categories.limitReserveLabel}
              value={limitReserve}
              onValueChange={setLimitReserve}
              style={{ width: '100%', marginTop: 8, background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 14, padding: '11px 14px', color: 'var(--aurora-hi)', fontSize: 13, fontFamily: "'Manrope', sans-serif", outline: 'none', boxSizing: 'border-box' }}
            />
            </>
          ) : editing?.hasFixedExpenses && autoLimit && !sharedFlag ? (
            <>
            <div style={{
              padding: '10px 14px', borderRadius: 12,
              background: 'color-mix(in srgb, var(--aurora-violet) 8%, transparent)', border: '1px solid color-mix(in srgb, var(--aurora-violet) 20%, transparent)',
              fontSize: 12, color: 'var(--aurora-violet-text)', fontFamily: "'Manrope', sans-serif", lineHeight: 1.4,
            }}>
              {editing?.budgetLimit != null && editing.budgetLimit > 0
                ? t.expenses.categories.autoLimitComputed.replace('{amount}', String(editing.budgetLimit))
                : t.expenses.categories.autoLimitDesc}
            </div>
            <AmountInput
              placeholder={t.expenses.categories.limitReserveLabel}
              value={limitReserve}
              onValueChange={setLimitReserve}
              style={{ width: '100%', marginTop: 8, background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 14, padding: '11px 14px', color: 'var(--aurora-hi)', fontSize: 13, fontFamily: "'Manrope', sans-serif", outline: 'none', boxSizing: 'border-box' }}
            />
            </>
          ) : (
            <AmountInput
              placeholder={`${t.expenses.categories.limitLabel} · ${t.expenses.categories.limitOptional}`}
              value={budgetLimit}
              onValueChange={setBudgetLimit}
              style={{ width: '100%', background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 14, padding: '11px 14px', color: 'var(--aurora-hi)', fontSize: 13, fontFamily: "'Manrope', sans-serif", outline: 'none', boxSizing: 'border-box' }}
            />
          )}
        </div>

        {sharingOn && editing && catType === 'expense' && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 12, color: sharedFlag ? 'var(--aurora-violet-text)' : 'var(--aurora-lo)', fontWeight: 600, fontFamily: "'Manrope', sans-serif" }}>
                👥 {t.expenses.categories.sharedLabel}
              </span>
              <button
                type="button"
                onClick={() => setSharedFlag(v => !v)}
                style={{
                  width: 38, height: 22, borderRadius: 11, border: 'none', cursor: 'pointer',
                  background: sharedFlag ? 'linear-gradient(135deg,var(--aurora-violet),var(--aurora-fuchsia))' : 'var(--aurora-glass)',
                  position: 'relative', transition: 'background 0.2s', flexShrink: 0,
                }}
                aria-label={t.expenses.categories.sharedLabel}
              >
                <span style={{
                  position: 'absolute', top: 3, left: sharedFlag ? 19 : 3,
                  width: 16, height: 16, borderRadius: '50%', background: 'white',
                  transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
                }} />
              </button>
            </div>
            <p style={{ fontSize: 12, color: 'var(--aurora-faint)', fontFamily: "'Manrope', sans-serif", lineHeight: 1.4, margin: '6px 0 0' }}>
              {t.expenses.categories.sharedDesc}
            </p>
          </div>
        )}
      </CompactModal>

      {/* Auto-limit overwrite warning */}
      {autoLimitWarning && (
        <div
          className="fade-in"
          style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(4,3,8,0.6)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
          onClick={() => setAutoLimitWarning(false)}
        >
          <div
            ref={autoLimitModalRef} {...autoLimitModalProps}
            className="modal-in"
            style={{ outline: 'none', width: '100%', maxWidth: 380, background: 'var(--aurora-panel)', border: '1px solid var(--aurora-gline)', borderRadius: 26, padding: 20, boxShadow: '0 30px 70px rgba(0,0,0,0.6)' }}
            onClick={e => e.stopPropagation()}
          >
            <h2 id={autoLimitModalTitleId} tabIndex={-1} style={{ outline: 'none', fontFamily: "'Outfit', sans-serif", fontSize: 15, fontWeight: 700, color: 'var(--aurora-hi)', margin: '0 0 10px' }}>{t.expenses.overrideLimitTitle}</h2>
            <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-lo)', lineHeight: 1.5, margin: '0 0 18px' }}>
              {t.expenses.overrideLimitManual} <strong style={{ color: 'var(--aurora-hi)' }}>{formatAmount(Number(editing?.budgetLimit ?? 0))}</strong>.
              {t.expenses.overrideLimitQuestion}
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                onClick={() => { setAutoLimitWarning(false); void saveGuard.run(() => doSave(false)) }}
                style={{ flex: 1, height: 44, borderRadius: 14, background: 'var(--aurora-glass)', color: 'var(--aurora-lo)', fontSize: 12.5, fontWeight: 600, border: '1px solid transparent', cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}
              >
                {t.expenses.overrideLimitKeep}
              </button>
              <button
                type="button"
                onClick={() => { setAutoLimitWarning(false); void saveGuard.run(() => doSave()) }}
                style={{ flex: 1, height: 44, borderRadius: 14, background: 'linear-gradient(135deg, var(--aurora-violet), var(--aurora-fuchsia))', fontSize: 12.5, fontWeight: 700, color: 'white', border: 'none', cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}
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
        onCancel={() => { setDeleteId(null); setOpenSwipeId(null) }}
      />
    </div>
  )
}
