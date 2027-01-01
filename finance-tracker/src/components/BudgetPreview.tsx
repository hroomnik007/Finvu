import { useFormatters } from '../hooks/useFormatters'
import { useTranslation } from '../i18n'
import type { SharedBudget } from '../hooks/useSharedBudgets'
import { MemberSplit, SplitBar } from './CategoryBudget'
import { budgetLevel, BUDGET_LEVEL_COLOR, leftOf } from '../utils/budgetLevel'

/**
 * The chosen category's budget inside an add/edit form: spent (with the typed
 * amount) against the limit, and what that leaves — so the effect of a new
 * expense is visible before saving.
 */
export function BudgetPreview({ name, spent, limit, showAfter, shared }: {
  name: string
  /** Already including the amount being typed. */
  spent: number
  limit: number
  /** Add forms with an amount typed: say what the entry leaves. */
  showAfter: boolean
  /** Shared category: the family's spend (with the typed amount) against the common limit. */
  shared?: SharedBudget
}) {
  const { formatAmount } = useFormatters()
  const { t } = useTranslation()
  const color = BUDGET_LEVEL_COLOR[budgetLevel(spent, limit)]
  const left = leftOf(limit, spent)
  if (shared) {
    const over = -leftOf(shared.limit, shared.spent)
    return (
      <div style={{ borderRadius: 12, padding: '10px 12px', background: 'var(--aurora-glass)', border: '1px solid transparent', display: 'flex', flexDirection: 'column', gap: 6, fontFamily: "'Manrope', sans-serif", fontSize: 13 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '2px 8px', flexWrap: 'wrap', color: 'var(--aurora-lo)' }}>
          <span>{t.expenses.categories.sharedLimitName.replace('{name}', name)}</span>
          <b style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', color: over > 0 ? 'var(--aurora-over)' : 'var(--aurora-hi)' }}>{formatAmount(shared.spent)} {t.expenses.categories.ofLimit.replace('{amount}', formatAmount(shared.limit))}</b>
        </div>
        <SplitBar parts={shared.split} spent={shared.spent} limit={shared.limit} height={6} />
        <MemberSplit parts={shared.split} />
        {over > 0
          ? <span style={{ color: 'var(--aurora-over)' }}>{t.expenses.categories.limitPassedBy.replace('{amount}', formatAmount(over))}</span>
          : showAfter && <span style={{ color: 'var(--aurora-faint)' }}>{t.fab.leftAfter.replace('{amount}', formatAmount(-over))}</span>}
      </div>
    )
  }
  return (
    <div style={{ borderRadius: 12, padding: '10px 12px', background: 'var(--aurora-glass)', border: '1px solid transparent' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, marginBottom: 6, color: 'var(--aurora-lo)', fontFamily: "'Manrope', sans-serif" }}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
        <span style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{formatAmount(spent)} / {formatAmount(limit)}</span>
      </div>
      <div style={{ height: 4, borderRadius: 2, background: 'var(--aurora-gline)', overflow: 'hidden' }}>
        <div style={{ height: '100%', borderRadius: 2, width: `${Math.min((spent / limit) * 100, 100)}%`, background: color }} />
      </div>
      {showAfter && (
        <div style={{ marginTop: 6, fontFamily: "'Manrope', sans-serif", fontSize: 13, color: left < 0 ? 'var(--aurora-rose)' : 'var(--aurora-faint)' }}>
          {left >= 0
            ? t.fab.leftAfter.replace('{amount}', formatAmount(left))
            : t.fab.overAfter.replace('{amount}', formatAmount(-left))}
        </div>
      )}
    </div>
  )
}
