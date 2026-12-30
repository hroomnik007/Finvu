import { useState } from 'react'
import { ChevronDown, Plus } from 'lucide-react'
import { GlassCard } from './GlassCard'
import { CategoryIconTile } from './CategoryIconTile'
import { useFormatters } from '../hooks/useFormatters'
import { useTranslation } from '../i18n'
import { budgetLevel, BUDGET_LEVEL_COLOR } from '../utils/budgetLevel'
import type { MemberShare } from './CategoryBudget'

export interface SharedCategoryTile {
  id: string
  name: string
  icon: string
  color: string
  shared: boolean
  /** Family budget of the category (0 = none). */
  limit: number
  /** What the whole family spent in the category this month. */
  spent: number
  /** Who spent how much of it, in the members' colours. */
  split: MemberShare[]
  /** The common limit is exactly the household's fixed payments (no reserve). */
  limitFixedOnly?: boolean
}

interface Props {
  tiles: SharedCategoryTile[]
  onShare: (id: string) => void
  onUnshare: (id: string) => void
}

type Part = Pick<MemberShare, 'id' | 'name' | 'amount' | 'color'>

function MembersBar({ parts, scale, height }: { parts: Part[]; scale: number; height: number }) {
  return (
    <span aria-hidden style={{ display: 'flex', gap: 2, height, borderRadius: 99, background: 'var(--aurora-track)', overflow: 'hidden' }}>
      {parts.map(p => <span key={p.id} style={{ width: `${(p.amount / (scale || 1)) * 100}%`, background: p.color }} />)}
    </span>
  )
}

/**
 * The household's shared categories: what is left of the common limits and who
 * spent how much on top, then one short row per category (worst first). A tap
 * on a row shows the members' sums and lets the category go. The others can be
 * added from the fold at the end.
 */
export function SharedCategoriesCard({ tiles, onShare, onUnshare }: Props) {
  const { t, locale } = useTranslation()
  const { formatAmount, formatAmountWhole, formatPercent } = useFormatters()
  const ht = t.household
  const [openId, setOpenId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)

  // Members in the same order in every bar
  const byName = (a: Part, b: Part) => a.name.localeCompare(b.name, locale)
  const shared = tiles.filter(x => x.shared).map(x => ({ ...x, split: [...x.split].sort(byName) }))
  const others = tiles.filter(x => !x.shared)
  const levelOf = (x: SharedCategoryTile) => budgetLevel(x.spent, x.limit, x.limitFixedOnly)
  const over = shared.filter(x => levelOf(x) === 'over').length
  const totalSpent = shared.reduce((s, x) => s + x.spent, 0)
  const limited = shared.filter(x => x.limit > 0)
  const totalLimit = limited.reduce((s, x) => s + x.limit, 0)
  // Only categories with a limit can have something left
  const left = totalLimit - limited.reduce((s, x) => s + x.spent, 0)

  const members = new Map<string, Part>()
  for (const p of shared.flatMap(x => x.split)) {
    members.set(p.id, { ...p, amount: (members.get(p.id)?.amount ?? 0) + p.amount })
  }
  const memberParts = [...members.values()].sort(byName)
  const legend = (p: Part, extra?: string) => (
    <span key={p.id} className="member-line">
      <i style={{ background: p.color }} />
      <span>{p.name}</span>
      <b>{formatAmount(p.amount)}{extra && <small> {extra}</small>}</b>
    </span>
  )

  return (
    <GlassCard radius={20}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 28, marginBottom: 10 }}>
        <h3 className="card-title">{ht.sharedCategoriesTitle}</h3>
        {over > 0 && <span className="over-chip">{ht.sharedOver.replace('{n}', String(over))}</span>}
      </div>

      <div className={shared.length > 0 ? 'split-card' : undefined}>
        {shared.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
            <div>
              <div className="big-sum" style={totalLimit > 0 && left < 0 ? { color: 'var(--aurora-over)' } : undefined}>{formatAmount(totalLimit > 0 ? Math.abs(left) : totalSpent)}</div>
              <div className="quiet-line">
                {totalLimit > 0
                  ? (left < 0 ? ht.sharedOverOf : ht.sharedLeftOf).replace('{limit}', formatAmountWhole(totalLimit)).replace('{spent}', formatAmount(totalSpent))
                  : ht.sharedSpend}
              </div>
            </div>
            <MembersBar parts={memberParts} scale={Math.max(totalSpent, totalLimit)} height={14} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {memberParts.map(p => legend(p, formatPercent(totalSpent > 0 ? (p.amount / totalSpent) * 100 : 0)))}
            </div>
          </div>
        )}

        <div style={{ minWidth: 0 }}>
          <div className="cat-rows">
            {shared.map(x => {
              const level = levelOf(x)
              const open = openId === x.id
              const status = x.limit > 0
                ? level === 'over' ? t.dashboard.budgetOverBy.replace('{amount}', formatAmount(x.spent - x.limit))
                  : level === 'planned' ? `✓ ${t.expenses.categories.paidAsPlanned}`
                  : t.dashboard.budgetLeft.replace('{amount}', formatAmount(x.limit - x.spent))
                : t.expenses.categories.noLimit
              return (
                <div key={x.id}>
                  <button type="button" className="cat-row" aria-expanded={open} onClick={() => setOpenId(open ? null : x.id)}>
                    <CategoryIconTile icon={x.icon} color={x.color} />
                    <span className="cat-row-main">
                      <span className="cat-row-top">
                        <span className="cat-row-name">{x.name}</span>
                        <span className="cat-row-sum" style={level === 'over' ? { color: BUDGET_LEVEL_COLOR.over } : undefined}>
                          {formatAmount(x.spent)}{x.limit > 0 && <small> / {formatAmountWhole(x.limit)}</small>}
                        </span>
                      </span>
                      <MembersBar parts={x.split} scale={Math.max(x.spent, x.limit)} height={7} />
                    </span>
                  </button>
                  {open && (
                    <div className="cat-detail">
                      {x.split.map(p => legend(p))}
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0 12px' }}>
                        <span style={{ fontWeight: 700, color: level === 'ok' ? 'var(--aurora-lo)' : BUDGET_LEVEL_COLOR[level] }}>{status}</span>
                        <button type="button" className="card-link" style={{ minHeight: 40 }} aria-label={`${ht.sharedStop}: ${x.name}`} onClick={() => onUnshare(x.id)}>{ht.sharedStop}</button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {others.length > 0 && (
            <>
              <button type="button" className="fold-btn" aria-expanded={adding} onClick={() => setAdding(o => !o)} style={shared.length > 0 ? { borderTop: '1px solid var(--aurora-gline)', marginTop: 6, paddingTop: 6 } : undefined}>
                <span>{ht.sharedAddMore}</span>
                <span className="fold-count">{others.length}</span>
                <ChevronDown size={16} aria-hidden style={{ transform: adding ? 'rotate(180deg)' : 'none' }} />
              </button>
              {adding && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 8 }}>
                  {others.map(x => (
                    <button key={x.id} type="button" className="soft-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0 14px', maxWidth: '100%' }} onClick={() => onShare(x.id)}>
                      <Plus size={15} aria-hidden style={{ flexShrink: 0 }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </GlassCard>
  )
}
