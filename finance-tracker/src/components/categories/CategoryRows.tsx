// The rows of Kategórie: the everyday one with its budget and a detail under
// it, and the one for arranging (select several, drag to reorder).
import { Check, GripVertical, Pencil, Receipt, Users } from 'lucide-react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useFormatters } from '../../hooks/useFormatters'
import { useTranslation } from '../../i18n'
import type { Category } from '../../types'
import { sharedFixedLimit } from '../../utils/sharedLimit'
import { budgetLevel, limitIsFixedOnly, BUDGET_LEVEL_COLOR } from '../../utils/budgetLevel'
import { useIsDesktop } from '../../hooks/useIsDesktop'
import { limitFigure } from '../../utils/categoryFigure'
import { CategoryIconTile } from '../CategoryIconTile'
import { CategoryRings } from '../CategoryTiles'
import { SplitBar } from '../CategoryBudget'
import type { MemberShare } from '../CategoryBudget'

export type BudgetStatus = { categoryId: string; spent: number; percentage: number; limit: number }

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

const SharedMark = () => {
  const { t } = useTranslation()
  return <Users size={13} color="var(--aurora-faint)" aria-label={t.expenses.categories.sharedBadge} style={{ display: 'inline', marginLeft: 6, verticalAlign: '-1px' }} />
}

// Desktop: the detail floats under its tile; without room there it opens above it
function placeDetail(el: HTMLDivElement | null) {
  const cell = el?.parentElement
  if (!el || !cell) return
  const height = el.offsetHeight + 24
  const { top, bottom } = cell.getBoundingClientRect()
  el.classList.toggle('is-up', bottom + height > window.innerHeight && top - height > 0)
}

export interface CategoryRowProps {
  cat: Category
  /** Own spend, or the family's for a shared category. */
  status: BudgetStatus | undefined
  /** Shared category only: who spent how much of it. */
  split?: MemberShare[]
  /** This month's spend of all categories, for the share. */
  totalSpent: number
  daysLeft: number
  /** Fixed payments of the category still to come this month; undefined = not known here. */
  fixedToCome: number | undefined
  open: boolean
  onToggle: () => void
  onEdit: () => void
  onShowPayments: () => void
}

/** Spend, limit and level of a category, the same for its tile, ring and detail. */
function stateOf({ cat, status }: Pick<CategoryRowProps, 'cat' | 'status'>) {
  const spent = status?.spent ?? 0
  const limit = cat.budgetLimit != null ? status?.limit ?? 0 : 0
  const fixedOnly = limitIsFixedOnly(cat)
  const level = budgetLevel(spent, limit, fixedOnly)
  return { spent, limit, fixedOnly, level, color: BUDGET_LEVEL_COLOR[level], loud: level === 'over' || level === 'near' }
}

function statusText({ spent, limit, level }: ReturnType<typeof stateOf>, formatAmount: (n: number) => string, t: ReturnType<typeof useTranslation>['t']): string {
  const ct = t.expenses.categories
  return limit <= 0 ? ct.noLimit
    : level === 'over' ? t.dashboard.budgetOverBy.replace('{amount}', formatAmount(spent - limit))
    : level === 'planned' ? `✓ ${ct.paidAsPlanned}`
    : ct.leftAmount.replace('{amount}', formatAmount(limit - spent))
}

/** Members, share, sum a day and the links to the payments and the form. */
function CategoryDetail({ row, floating }: { row: CategoryRowProps; /** Desktop: floats out of the tile, which already says the sums. */ floating?: boolean }) {
  const { t } = useTranslation()
  const { formatAmount, formatAmountWhole, formatPercent } = useFormatters()
  const ct = t.expenses.categories
  const { cat, split, totalSpent, daysLeft, fixedToCome, onEdit, onShowPayments } = row
  const { spent, limit, fixedOnly, color, loud } = stateOf(row)
  const breakdown = limitBreakdown(cat, formatAmount, t)
  const free = fixedToCome === undefined ? 0 : limit - spent - fixedToCome
  const members = split?.filter(m => m.amount > 0) ?? []
  return (
    <div ref={floating ? placeDetail : undefined} className="cat-detail">
      {!floating && (
        <span className="cat-row-top">
          <b>{cat.name}{cat.shared && <SharedMark />}</b>
          <b style={{ whiteSpace: 'nowrap', color: loud ? color : undefined }}>{formatAmount(spent)}{limit > 0 && <small> / {formatAmountWhole(limit)}</small>}</b>
        </span>
      )}
      {members.map(m => (
        <span key={m.id} className="member-line"><i style={{ background: m.color }} /><span>{m.me ? ct.you : m.name}</span><b>{formatAmount(m.amount)}</b></span>
      ))}
      {breakdown && <span className="quiet-line">{breakdown}</span>}
      {totalSpent > 0 && <span className="cat-row-top"><span className="quiet-line">{ct.shareOfSpending}</span><b>{formatPercent((spent / totalSpent) * 100)}</b></span>}
      {limit > 0 && !fixedOnly && free > 0 && daysLeft > 0 && (
        <span className="cat-row-top"><span className="quiet-line">{ct.perDayLeft}</span><b>{formatAmount(free / daysLeft)}</b></span>
      )}
      <span style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 2 }}>
        <button type="button" className="soft-pill cat-action" onClick={onShowPayments}><Receipt size={15} aria-hidden />{ct.showPayments}</button>
        <button type="button" className="soft-pill cat-action" onClick={onEdit}><Pencil size={14} aria-hidden />{ct.bulkEdit}</button>
      </span>
    </div>
  )
}

/**
 * Desktop: one expense category as a tile with its spend, a bar against the
 * limit and what is left in money. A shared category counts the whole family
 * (its limit is common). A tap opens the detail.
 */
function CategoryRow({ row }: { row: CategoryRowProps }) {
  const { t } = useTranslation()
  const { formatAmount, formatAmountWhole, formatPercent } = useFormatters()
  const { cat, open, onToggle } = row
  const state = stateOf(row)
  const { spent, limit, color, loud } = state

  return (
    <div data-cat-id={cat.id} className={loud ? 'cat-cell is-loud' : 'cat-cell'} style={loud ? { ['--cell-tint' as string]: color } : undefined}>
      <button type="button" className="cat-row" aria-expanded={open} onClick={onToggle}>
        <CategoryIconTile icon={cat.icon} color={cat.color} />
        <span className="cat-row-main">
          <span className="cat-row-top">
            <span className="cat-row-name">{cat.name}{cat.shared && <SharedMark />}</span>
            <span className="cat-row-sum">{formatAmount(spent)}</span>
          </span>
          {limit > 0 && <SplitBar title={formatPercent((spent / limit) * 100)} parts={[{ id: 'all', amount: spent, color }]} spent={spent} limit={limit} height={7} />}
          <span className="cat-row-top cat-row-note">
            <span style={loud ? { color, fontWeight: 700 } : undefined}>{statusText(state, formatAmount, t)}</span>
            {limit > 0 && <span>{t.expenses.categories.ofLimit.replace('{amount}', formatAmountWhole(limit))}</span>}
          </span>
        </span>
      </button>
      {open && <CategoryDetail row={row} floating />}
    </div>
  )
}

/** A group of categories: rings on the phone (the detail opens under the ring's row), tiles on desktop. */
export function CategoryGroup({ rows }: { rows: CategoryRowProps[] }) {
  const { t } = useTranslation()
  const { formatAmount, formatAmountWhole } = useFormatters()
  const isDesktop = useIsDesktop()
  if (isDesktop) return <div className="cat-grid">{rows.map(row => <CategoryRow key={row.cat.id} row={row} />)}</div>
  return (
    <CategoryRings items={rows.map(row => {
      const state = stateOf(row)
      const { spent, limit, level, color, loud } = state
      const text = statusText(state, formatAmount, t)
      return {
        id: row.cat.id!, name: row.cat.name, icon: row.cat.icon, color: row.cat.color,
        ...limitFigure(spent, limit, color),
        short: limit <= 0 ? t.expenses.categories.noLimit : level === 'planned' ? '✓' : formatAmountWhole(Math.round(limit - spent)),
        text, label: text, tone: loud ? color : undefined,
        open: row.open, onSelect: row.onToggle, detail: <CategoryDetail row={row} />,
      }
    })} />
  )
}

/** While arranging: a tap selects the category, the handle drags it. */
export function ArrangeCategoryRow({ cat, selected, onToggle }: { cat: Category; selected: boolean; onToggle: () => void }) {
  const { t } = useTranslation()
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: cat.id! })
  return (
    <div ref={setNodeRef} style={{ display: 'flex', alignItems: 'center', gap: 4, transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.85 : 1, position: 'relative', zIndex: isDragging ? 2 : undefined, background: 'var(--aurora-card)' }}>
      <button type="button" className="cat-row" role="checkbox" aria-checked={selected} onClick={onToggle} style={{ flex: 1, minWidth: 0, margin: '0 0 0 -8px' }}>
        <span aria-hidden className={selected ? 'pick-dot is-on' : 'pick-dot'}>{selected && <Check size={14} strokeWidth={3} />}</span>
        <CategoryIconTile icon={cat.icon} color={cat.color} size={34} />
        <span className="cat-row-main"><span className="cat-row-name">{cat.name}{cat.shared && <SharedMark />}</span></span>
      </button>
      <button type="button" {...attributes} {...listeners} aria-label={`${t.common.reorder}: ${cat.name}`} style={{ width: 44, height: 44, marginRight: -10, border: 'none', background: 'transparent', color: 'var(--aurora-faint)', display: 'grid', placeItems: 'center', flexShrink: 0, cursor: isDragging ? 'grabbing' : 'grab', touchAction: 'none' }}>
        <GripVertical size={16} aria-hidden />
      </button>
    </div>
  )
}
