// The category card in its four layouts (desktop grid and list, phone card
// and row), all sortable by drag and drop.
import { Tag, GripVertical, Users } from 'lucide-react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { SwipeableRow } from '../SwipeableRow'
import { CATEGORY_ICON_MAP } from '../../utils/categoryIcons'
import { useTranslation } from '../../i18n'
import type { Category } from '../../types'
import { sharedFixedLimit } from '../../utils/sharedLimit'
import { budgetLevel, limitIsFixedOnly, BUDGET_LEVEL_COLOR } from '../../utils/budgetLevel'
import { CategoryBudget } from '../CategoryBudget'
import type { MemberShare } from '../CategoryBudget'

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

export type BudgetStatus = { categoryId: string; spent: number; percentage: number; limit: number }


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

export function SortableGridCard({ cat, status, familyStatus, split, formatAmount, t, onEdit, severity, selected }: CardProps) {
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

export function SortableListCard(props: CardProps) {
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

export function SortableMobileCard({ cat, status, familyStatus, split, formatAmount, t, onEdit, onDelete, isSwipeOpen, onSwipeOpen, severity, selected }: CardProps) {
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
export function SortableMobileRow({ cat, status, familyStatus, split, formatAmount, t, onEdit, onDelete, isSwipeOpen, onSwipeOpen, severity, selected }: CardProps) {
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
