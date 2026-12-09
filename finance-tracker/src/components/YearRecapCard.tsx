import { useQuery } from '@tanstack/react-query'
import { GlassCard } from './GlassCard'
import { getMonthlySeries } from '../api/transactions'
import type { SeriesMonth } from '../api/transactions'
import { getAllTransactions } from '../api/allTransactions'
import { buildYearRecap } from '../utils/yearRecap'
import { useFormatters } from '../hooks/useFormatters'
import { useTranslation } from '../i18n'

const label: React.CSSProperties = { fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 700, color: 'var(--aurora-faint)', marginBottom: 4 }
const value: React.CSSProperties = { fontFamily: "'Outfit', sans-serif", fontSize: 17, fontWeight: 700, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
const sub: React.CSSProperties = { fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-lo)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }

/**
 * "Rok v číslach" on Ročný prehľad (December and January only, see recapYear):
 * savings rate, the most expensive month, the category that grew most, no-spend
 * days and the most frequent merchant.
 */
export function YearRecapCard({ year, months, savingsRate, scope, trackingStart }: {
  year: number
  months: SeriesMonth[]
  savingsRate: number | null
  scope: 'personal' | 'family'
  trackingStart: string | null
}) {
  const { t } = useTranslation()
  const { formatAmount, formatAmountWhole, formatPercent } = useFormatters()
  const { data: prev } = useQuery({
    queryKey: ['monthlySeries', `${year - 1}-01`, `${year - 1}-12`, scope, 'categories'],
    queryFn: () => getMonthlySeries(`${year - 1}-01`, `${year - 1}-12`, scope, 'categories'),
  })
  const { data: expenses } = useQuery({
    queryKey: ['yearVariableExpenses', year, scope],
    queryFn: () => getAllTransactions({ type: 'expense', isFixed: false, from: `${year}-01-01`, to: `${year}-12-31`, scope }),
  })
  if (!expenses) return null
  const recap = buildYearRecap({ year, months, prevMonths: prev?.months ?? [], expenses, trackingStart, today: new Date() })

  const tiles: { key: string; label: string; value: string; sub?: string; color?: string }[] = []
  if (savingsRate !== null) tiles.push({ key: 'rate', label: t.dashboard.savingsRate, value: formatPercent(savingsRate), color: savingsRate >= 0 ? 'var(--aurora-emerald)' : 'var(--aurora-rose)' })
  if (recap.topMonth) tiles.push({ key: 'month', label: t.annual.recapTopMonth, value: t.months[Number(recap.topMonth.month.slice(5)) - 1], sub: `−${formatAmount(recap.topMonth.expense)}` })
  if (recap.grew) tiles.push({ key: 'grew', label: t.annual.recapGrew, value: recap.grew.name, sub: t.annual.recapGrewVs.replace('{amount}', formatAmountWhole(recap.grew.to - recap.grew.from)).replace('{year}', String(year - 1)) })
  tiles.push({ key: 'nospend', label: t.dashboard.noSpendDays, value: String(recap.noSpend), color: 'var(--aurora-emerald)' })
  if (recap.merchant) tiles.push({ key: 'merchant', label: t.annual.recapMerchant, value: recap.merchant.name, sub: t.annual.recapTimes.replace('{n}', String(recap.merchant.count)) })

  return (
    <GlassCard radius={18} style={{ padding: '14px 16px' }}>
      <h2 style={{ fontFamily: "'Outfit', sans-serif", fontSize: 15, fontWeight: 700, color: 'var(--aurora-hi)', margin: '0 0 12px' }}>{t.annual.recapTitle.replace('{year}', String(year))}</h2>
      <div className="year-recap-grid">
        {tiles.map(tile => (
          <div key={tile.key} style={{ minWidth: 0 }}>
            <div style={label}>{tile.label}</div>
            <div style={{ ...value, color: tile.color ?? value.color }} title={tile.value}>{tile.value}</div>
            {tile.sub && <div style={sub}>{tile.sub}</div>}
          </div>
        ))}
      </div>
    </GlassCard>
  )
}
