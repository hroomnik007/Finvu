import { useQuery } from '@tanstack/react-query'
import { getMonthlySeries } from '../api/transactions'
import type { SeriesMonth } from '../api/transactions'
import { getAllTransactions } from '../api/allTransactions'
import { buildYearRecap } from '../utils/yearRecap'
import { useFormatters } from '../hooks/useFormatters'
import { useIsDesktop } from '../hooks/useIsDesktop'
import { useTranslation } from '../i18n'

const label: React.CSSProperties = { fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 700, color: 'var(--aurora-faint)', marginBottom: 4 }
const value: React.CSSProperties = { fontFamily: "'Outfit', sans-serif", fontSize: 17, fontWeight: 700, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
const sub: React.CSSProperties = { fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-lo)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }

/**
 * The year's facts in the Ročný prehľad year card (December and January only,
 * see recapYear), under its totals: the most expensive month, the category
 * that grew most, no-spend days and the most frequent merchant. The savings
 * rate is among the totals above, so it is not repeated here (R1).
 */
export function YearRecapTiles({ year, months, scope, trackingStart }: {
  year: number
  months: SeriesMonth[]
  scope: 'personal' | 'family'
  trackingStart: string | null
}) {
  const { t } = useTranslation()
  const { formatAmount, formatAmountWhole } = useFormatters()
  const isDesktop = useIsDesktop()
  const { data: prev } = useQuery({
    queryKey: ['monthlySeries', `${year - 1}-01`, `${year - 1}-12`, scope, 'categories'],
    queryFn: () => getMonthlySeries(`${year - 1}-01`, `${year - 1}-12`, scope, 'categories'),
  })
  const { data: expenses } = useQuery({
    queryKey: ['yearVariableExpenses', year, scope],
    queryFn: () => getAllTransactions({ type: 'expense', isFixed: false, from: `${year}-01-01`, to: `${year}-12-31`, scope }),
    // A transfer between members is no spending
    select: rows => rows.filter(r => !r.isTransfer),
  })
  if (!expenses) return null
  const recap = buildYearRecap({ year, months, prevMonths: prev?.months ?? [], expenses, trackingStart, today: new Date() })

  const tiles: { key: string; label: string; value: string; sub?: string; /** On the phone, in one line behind the value */ short?: string; color?: string }[] = []
  if (recap.topMonth) tiles.push({ key: 'month', label: t.annual.recapTopMonth, value: t.months[Number(recap.topMonth.month.slice(5)) - 1], sub: `−${formatAmount(recap.topMonth.expense)}`, short: formatAmount(recap.topMonth.expense) })
  if (recap.grew) tiles.push({ key: 'grew', label: t.annual.recapGrew, value: recap.grew.name, sub: t.annual.recapGrewVs.replace('{amount}', formatAmountWhole(recap.grew.to - recap.grew.from)).replace('{year}', String(year - 1)), short: `+${formatAmountWhole(recap.grew.to - recap.grew.from)}` })
  tiles.push({ key: 'nospend', label: t.dashboard.noSpendDays, value: String(recap.noSpend), color: 'var(--aurora-emerald)' })
  if (recap.merchant) tiles.push({ key: 'merchant', label: t.annual.recapMerchant, value: recap.merchant.name, sub: t.annual.recapTimes.replace('{n}', String(recap.merchant.count)), short: `${recap.merchant.count}×` })

  if (!isDesktop) return (
    <div style={{ marginTop: 10 }}>
      {tiles.map(tile => <div key={tile.key} className="fact-row"><span>{tile.label}</span><b>{[tile.value, tile.short].filter(Boolean).join(' · ')}</b></div>)}
    </div>
  )
  return (
    <div className="year-recap-grid" style={{ '--n': tiles.length, borderTop: '1px solid var(--aurora-gline)', marginTop: 14, paddingTop: 14 } as React.CSSProperties}>
      {tiles.map(tile => (
        <div key={tile.key} style={{ minWidth: 0 }}>
          <div style={label}>{tile.label}</div>
          <div style={{ ...value, color: tile.color ?? value.color }} title={tile.value}>{tile.value}</div>
          {tile.sub && <div style={sub}>{tile.sub}</div>}
        </div>
      ))}
    </div>
  )
}
