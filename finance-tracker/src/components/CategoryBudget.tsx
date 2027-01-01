import { isPastLimit } from '../utils/budgetLevel'
import { useTranslation } from '../i18n'
import { useFormatters } from '../hooks/useFormatters'

/** One member's part of a shared category's spend this month. */
export interface MemberShare { id: string; name: string; amount: number; color: string; me: boolean }

/** The spend per member in one bar, with a mark at the limit once it is passed. */
export function SplitBar({ parts, spent, limit, height, title }: { parts: Pick<MemberShare, 'id' | 'amount' | 'color'>[]; spent: number; limit: number; height: number; title?: string }) {
  const scale = Math.max(spent, limit) || 1
  return (
    <div title={title} style={{ position: 'relative', height, borderRadius: 4, background: 'var(--aurora-gline)', overflow: 'hidden', display: 'flex' }}>
      {parts.map(m => (
        <div key={m.id} style={{ height: '100%', width: `${(m.amount / scale) * 100}%`, background: m.color, transition: 'width 0.3s' }} />
      ))}
      {isPastLimit(spent, limit) && <div style={{ position: 'absolute', top: 0, bottom: 0, left: `calc(${(limit / scale) * 100}% - 1px)`, width: 2, background: 'var(--aurora-hi)' }} />}
    </div>
  )
}

/** "Ty 19,50 €  Danka 420,98 €" under a split bar; members who spent nothing are left out. */
export function MemberSplit({ parts }: { parts: MemberShare[] }) {
  const { t } = useTranslation()
  const { formatAmount } = useFormatters()
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 10px', fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)' }}>
      {parts.filter(m => m.amount > 0).map(m => (
        <span key={m.id} style={{ whiteSpace: 'nowrap' }}>
          <b style={{ color: `color-mix(in srgb, ${m.color} 62%, var(--aurora-hi))`, fontWeight: 700 }}>{m.me ? t.expenses.categories.you : m.name}</b> {formatAmount(m.amount)}
        </span>
      ))}
    </div>
  )
}
