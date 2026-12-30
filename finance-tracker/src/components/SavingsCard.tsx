import { useState } from 'react'
import { Target } from 'lucide-react'
import { GlassCard } from './GlassCard'
import { addDeposit, deleteDeposit } from '../api/savings'
import { showErrorToast, showToast } from '../lib/toastStore'
import { SAVINGS_ICON_MAP } from '../utils/savingsIcons'
import { apiErrorMessage } from '../utils/apiError'
import { useFormatters } from '../hooks/useFormatters'
import { useTranslation } from '../i18n'
import type { SavingsGoal } from '../types'

const QUICK = [50, 250]

/** Prehľad: the first goal still being saved for, with quick deposits that can be
 *  undone from the toast; the other goals are one line each. */
export function SavingsCard({ goals, onShowAll, onChanged }: { goals: SavingsGoal[]; onShowAll: () => void; onChanged: () => Promise<unknown> }) {
  const { t } = useTranslation()
  const { formatAmount, formatAmountWhole, formatPercent } = useFormatters()
  const [busy, setBusy] = useState(false)
  const pct = (g: SavingsGoal) => (g.targetAmount > 0 ? Math.min((g.savedAmount / g.targetAmount) * 100, 100) : 0)
  const pctText = (g: SavingsGoal) => (pct(g) >= 100 ? t.savings.doneChip : formatPercent(Math.floor(pct(g))))
  const main = goals.find(g => !g.paused && pct(g) < 100)
  const others = goals.filter(g => g !== main).slice(0, main ? 2 : 3)

  async function deposit(goal: SavingsGoal, wanted: number) {
    if (busy || !goal.id) return
    const goalId = goal.id
    const amount = Math.min(wanted, Math.round((goal.targetAmount - goal.savedAmount) * 100) / 100)
    setBusy(true)
    try {
      const { deposit: saved } = await addDeposit(goalId, amount)
      await onChanged()
      showToast(t.savings.quickDone.replace('{amount}', formatAmount(amount)).replace('{name}', goal.name), {
        variant: 'success',
        action: {
          label: t.common.undo,
          onAction: async () => {
            try { await deleteDeposit(goalId, saved.id); await onChanged() } catch (err) { showErrorToast(apiErrorMessage(err, t.common.saveFailed, t)) }
          },
        },
      })
    } catch (err) {
      showErrorToast(apiErrorMessage(err, t.common.saveFailed, t))
    } finally {
      setBusy(false)
    }
  }

  const tile = (g: SavingsGoal) => {
    const Icon = SAVINGS_ICON_MAP[g.icon ?? ''] ?? Target
    const color = g.color ?? 'var(--aurora-save)'
    return (
      <span style={{ width: 36, height: 36, borderRadius: 12, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: `color-mix(in srgb, ${color} 16%, transparent)` }}>
        <Icon size={17} color={color} strokeWidth={1.8} aria-hidden />
      </span>
    )
  }
  const name: React.CSSProperties = { fontFamily: "'Manrope', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
  const num: React.CSSProperties = { fontFamily: "'Outfit', sans-serif", fontWeight: 600, color: 'var(--aurora-hi)', flexShrink: 0 }

  return (
    <GlassCard>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 14 }}>
        <h3 className="card-title">{t.savings.dashboardTitle}</h3>
        <button type="button" className="card-link hit-44" onClick={onShowAll}>{t.savings.viewAll}</button>
      </div>
      {main && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: others.length > 0 ? 12 : 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {tile(main)}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={name}>{main.name}</div>
              <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-lo)' }}>{formatAmount(main.savedAmount)} {t.savings.ofAmount.replace('{amount}', formatAmount(main.targetAmount))}</div>
            </div>
            <span style={{ ...num, fontSize: 18 }}>{pctText(main)}</span>
          </div>
          <div style={{ height: 10, borderRadius: 99, background: 'var(--aurora-track)', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${pct(main)}%`, borderRadius: 99, background: main.color ?? 'var(--aurora-save)', transition: 'width .4s' }} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            {QUICK.map((q, i) => (
              <button key={q} type="button" className={i ? 'soft-pill is-filled' : 'soft-pill'} disabled={busy} aria-label={t.savings.quickAria.replace('{amount}', formatAmountWhole(q)).replace('{name}', main.name)} onClick={() => void deposit(main, q)}>
                +{formatAmountWhole(q)}
              </button>
            ))}
          </div>
        </div>
      )}
      {others.map((g, i) => (
        <div key={g.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', borderTop: main && i === 0 ? '1px solid var(--aurora-gline)' : 'none' }}>
          {tile(g)}
          <span style={{ ...name, flex: 1, minWidth: 0 }}>{g.name}</span>
          <span style={{ ...num, fontSize: 14 }}>{pctText(g)}</span>
        </div>
      ))}
    </GlassCard>
  )
}
