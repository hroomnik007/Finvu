import { useState, useEffect } from 'react'
import { X, Plus, Trash2, Calendar, Target, CalendarClock, Check, Ellipsis } from 'lucide-react'
import type { SavingsGoal, Deposit } from '../types'
import { useTranslation } from '../i18n'
import { formatDateLocale } from '../utils/format'
import { SAVINGS_ICON_MAP } from '../utils/savingsIcons'
import AmountInput from './AmountInput'
import { parseAmountInput } from '../utils/amountInput'
import { useSubmitGuard } from '../hooks/useSubmitGuard'
import { useSaveFeedback } from '../hooks/useSaveFeedback'
import { useModalA11y } from '../hooks/useModalA11y'
import { useFormatters } from '../hooks/useFormatters'
import { pluralText } from '../utils/plural'

interface SavingsDetailModalProps {
  goal: SavingsGoal | null
  deposits?: Deposit[]
  onClose: () => void
  onEdit: () => void
  onDelete?: () => void
  onDeposit: (amount: number) => Promise<void>
  onDeleteDeposit?: (depositId: string) => Promise<void>
  onPause?: () => Promise<void>
  onResume?: () => Promise<void>
  onArchive?: (archived: boolean) => Promise<void>
  onRaiseTarget?: () => void
  formatAmount: (n: number) => string
  /** Shared goal block (N4), shown above Plán */
  shared?: React.ReactNode
  /** Signed-in user: a shared goal lets each person delete only their own deposits */
  currentUserId?: string
}

/** What has to be put aside each month to meet the deadline (Finvu makes no automatic transfers). */
function calcMonthly(goal: SavingsGoal): number {
  if (!goal.deadline) return 0
  const today = new Date()
  const deadline = new Date(goal.deadline)
  const ml = Math.max(1, (deadline.getFullYear() - today.getFullYear()) * 12 + (deadline.getMonth() - today.getMonth()))
  return Math.max(0, goal.targetAmount - goal.savedAmount) / ml
}

function daysUntil(deadline: string): number {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const target = new Date(deadline)
  target.setHours(0, 0, 0, 0)
  return Math.round((target.getTime() - today.getTime()) / 86400000)
}

export function SavingsDetailModal({ goal, deposits = [], onClose, onEdit, onDelete, onDeposit, onDeleteDeposit, onPause, onResume, onArchive, onRaiseTarget, formatAmount, shared, currentUserId }: SavingsDetailModalProps) {
  const { t, locale } = useTranslation()
  const { formatPercent } = useFormatters()
  const [depositMode, setDepositMode] = useState(false)
  const [depositInput, setDepositInput] = useState('')
  const depositGuard = useSubmitGuard()
  const saving = depositGuard.pending
  const feedback = useSaveFeedback()
  const [pauseLoading, setPauseLoading] = useState(false)
  const [animated, setAnimated] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Replay the progress animation for each goal: reset during render, start it in an effect
  const goalId = goal?.id ?? null
  const [animatedFor, setAnimatedFor] = useState(goalId)
  if (goalId !== animatedFor) {
    setAnimatedFor(goalId)
    setAnimated(false)
    setMenuOpen(false)
  }
  useEffect(() => {
    if (!goalId) return
    const timer = setTimeout(() => setAnimated(true), 60)
    return () => clearTimeout(timer)
  }, [goalId])

  const { panelRef, titleId, dialogProps } = useModalA11y({ open: !!goal, onClose })

  if (!goal) return null

  const rawPct = goal.targetAmount > 0 ? (goal.savedAmount / goal.targetAmount) * 100 : 0
  const pct = Math.min(100, rawPct)
  const isCompleted = pct >= 100
  const accent = goal.color ?? 'var(--aurora-violet)'
  const displayPct = animated ? pct : 0
  const remaining = Math.max(0, goal.targetAmount - goal.savedAmount)
  const passed = !!goal.deadline && daysUntil(goal.deadline) < 0
  const monthly = !goal.paused && goal.deadline && !passed ? calcMonthly(goal) : 0
  const longDate = (d: string) => formatDateLocale(d, locale, { day: 'numeric', month: 'long', year: 'numeric' })
  const numDate = (d: string) => formatDateLocale(d, locale, { day: 'numeric', month: 'numeric', year: 'numeric' })

  // Guarded: Enter and the button share one in-flight flag, so a double
  // Enter / double tap can't add the deposit twice.
  function handleDeposit() {
    const amount = parseAmountInput(depositInput)
    if (!amount || amount <= 0) return
    void depositGuard.run(async () => {
      try {
        await onDeposit(amount)
        setDepositInput('')
        setDepositMode(false)
      } catch {
        feedback.failed()
      }
    })
  }

  async function handlePause() {
    if (!onPause) return
    setPauseLoading(true)
    try { await onPause() } finally { setPauseLoading(false) }
  }

  async function handleResume() {
    if (!onResume) return
    setPauseLoading(true)
    try { await onResume() } finally { setPauseLoading(false) }
  }


  const glassInputStyle = { flex: 1, padding: '11px 14px', borderRadius: 14, border: '1px solid var(--aurora-gline)', background: 'var(--aurora-glass)', color: 'var(--aurora-hi)', fontSize: 14, fontFamily: "'Manrope', sans-serif", outline: 'none', boxSizing: 'border-box' as const }

  const depositInputEl = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
    <div style={{ display: 'flex', gap: 8 }}>
      <AmountInput
        placeholder={t.savings.depositPlaceholder}
        value={depositInput} onValueChange={setDepositInput} autoFocus
        onKeyDown={e => { if (e.key === 'Enter') handleDeposit() }}
        style={glassInputStyle}
      />
      <button onClick={handleDeposit} disabled={saving || !((parseAmountInput(depositInput) ?? 0) > 0)} aria-busy={saving}
        style={{ padding: '0 18px', borderRadius: 14, background: 'var(--aurora-violet)', color: '#fff', fontSize: 14, fontWeight: 700, border: 'none', cursor: saving ? 'not-allowed' : 'pointer', fontFamily: "'Outfit', sans-serif", opacity: saving ? 0.7 : 1 }}>
        {saving ? t.common.saving : t.common.save}
      </button>
      <button onClick={() => { setDepositMode(false); setDepositInput('') }}
        aria-label={t.common.close}
        style={{ width: 44, height: 44, borderRadius: 14, border: '1px solid transparent', background: 'var(--aurora-glass)', color: 'var(--aurora-lo)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <X size={16} />
      </button>
    </div>
    <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', margin: 0 }}>{t.savings.depositHint}</p>
    </div>
  )

  // S2: the plan as it is (no automatic transfer, no reminder: Finvu has neither)
  const planRows = [
    { icon: Target, label: t.savings.goalAmount, sub: null as string | null, subColor: '', val: formatAmount(goal.targetAmount) },
    { icon: Calendar, label: t.savings.deadlineLabel, sub: passed ? t.savings.deadlinePassedSub : null, subColor: 'var(--aurora-amber)', val: goal.deadline ? numDate(goal.deadline) : t.savings.noDeadline },
    { icon: CalendarClock, label: t.savings.neededMonthly, sub: t.savings.neededMonthlySub, subColor: '', val: monthly > 0 ? formatAmount(monthly) : '—' },
  ]

  const sectionLabelStyle = { fontFamily: "'Outfit', sans-serif", fontSize: 14, color: 'var(--aurora-hi)', fontWeight: 600, margin: '0 0 4px' }
  const secondaryBtn: React.CSSProperties = { height: 38, borderRadius: 12, background: 'var(--aurora-glass)', border: '1px solid transparent', color: 'var(--aurora-hi)', fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, cursor: 'pointer' }

  // Shared goal (N4): a member only deposits; deposits say who made them
  const sharing = goal.sharing
  const isMember = sharing?.role === 'member'
  const isShared = !!sharing?.members?.some(m => m.status === 'accepted')
  const people = [sharing?.owner, ...(sharing?.members ?? [])].filter(Boolean)
  const personName = (userId: string) => people.find(p => p!.userId === userId)?.name ?? ''

  const depositsEl = deposits.length === 0 ? (
    <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-lo)', margin: '4px 0', textAlign: 'center' }}>{t.savings.noDeposits}</p>
  ) : (
    <div>
      {deposits.slice(0, 10).map((d, i) => (
        <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '11px 0', borderTop: i > 0 ? '1px solid var(--aurora-gline)' : 'none' }}>
          <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', flex: 1 }}>
            {formatDateLocale(d.date, locale, { day: 'numeric', month: 'short', year: 'numeric' })}
          </span>
          {isShared && d.userId && (
            <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-lo)', whiteSpace: 'nowrap' }}>{personName(d.userId)}</span>
          )}
          {confirmDeleteId === d.id ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)' }}>{t.savings.deleteDepositConfirm.replace('{amount}', formatAmount(d.amount))}</span>
              <button onClick={async () => { if (!onDeleteDeposit) return; setDeleting(true); try { await onDeleteDeposit(d.id) } finally { setDeleting(false); setConfirmDeleteId(null) } }} disabled={deleting}
                style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 700, color: 'var(--aurora-rose)', background: 'rgba(251,113,133,0.12)', border: '1px solid rgba(251,113,133,0.3)', borderRadius: 8, padding: '3px 8px', cursor: 'pointer', opacity: deleting ? 0.6 : 1 }}>
                {t.common.yes}
              </button>
              <button onClick={() => setConfirmDeleteId(null)}
                style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-lo)', background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 8, padding: '3px 8px', cursor: 'pointer' }}>
                {t.common.no}
              </button>
            </div>
          ) : (
            <>
              <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 13, fontWeight: 700, color: 'var(--aurora-emerald)' }}>+{formatAmount(d.amount)}</span>
              {onDeleteDeposit && (!d.userId || !currentUserId || d.userId === currentUserId) && (
                <button onClick={() => setConfirmDeleteId(d.id)}
                  style={{ width: 26, height: 26, borderRadius: 7, border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--aurora-faint)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
                  title={t.savings.deleteDeposit} aria-label={t.savings.deleteDeposit}>
                  <Trash2 size={13} />
                </button>
              )}
            </>
          )}
        </div>
      ))}
    </div>
  )

  // A reached goal needs a decision, not another deposit; an archived one can only come back
  if (isCompleted || goal.archived) {
    const actionBtn: React.CSSProperties = { width: '100%', height: 44, borderRadius: 14, fontSize: 14, fontWeight: 700, border: 'none', cursor: 'pointer', fontFamily: "'Outfit', sans-serif" }
    const archive = () => { void depositGuard.run(async () => { await onArchive?.(!goal.archived) }) }
    return (
      <div className="dlg-overlay fade-in" style={{ zIndex: 60 }} onClick={onClose}>
        <div className="dlg dlg-in" ref={panelRef} {...dialogProps} style={{ maxWidth: 440 }} onClick={e => { e.stopPropagation(); setMenuOpen(false) }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', position: 'relative' }}>
            {isMember ? <span /> : (
              <button type="button" className="dlg-round hit-44" aria-label={t.common.moreActions} title={t.common.moreActions} aria-expanded={menuOpen}
                onClick={e => { e.stopPropagation(); setMenuOpen(o => !o) }}>
                <Ellipsis size={16} />
              </button>
            )}
            {menuOpen && (
              <div className="dlg-menu">
                <button type="button" onClick={onEdit}>{t.common.edit}</button>
                {onDelete && <button type="button" onClick={onDelete} style={{ color: 'var(--aurora-rose)' }}>{t.common.delete}</button>}
              </div>
            )}
            <button type="button" className="dlg-round hit-44" onClick={onClose} aria-label={t.common.close} title={t.common.close}><X size={16} /></button>
          </div>

          <div style={{ textAlign: 'center', marginBottom: 20 }}>
            <div style={{ width: 64, height: 64, borderRadius: '50%', margin: '0 auto 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: `color-mix(in srgb, ${isCompleted ? 'var(--aurora-emerald)' : accent} 16%, transparent)` }}>
              {isCompleted
                ? <Check size={30} color="var(--aurora-emerald)" strokeWidth={2.4} aria-hidden />
                : (() => { const Icon = SAVINGS_ICON_MAP[goal.icon ?? ''] ?? Target; return <Icon size={28} color={accent} strokeWidth={1.8} aria-hidden /> })()}
            </div>
            <h2 id={titleId} tabIndex={-1} style={{ margin: 0, outline: 'none', fontFamily: "'Outfit', sans-serif", fontSize: 16, fontWeight: 600, color: 'var(--aurora-hi)', overflowWrap: 'anywhere' }}>{goal.name}</h2>
            <div style={{ fontFamily: "'Outfit', sans-serif", fontWeight: 700, fontSize: 30, color: 'var(--aurora-hi)', letterSpacing: '-0.5px', margin: '2px 0 4px' }}>{formatAmount(goal.savedAmount)}</div>
            <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-lo)', margin: 0 }}>
              {isCompleted
                ? [t.savings.reached, deposits.length > 0 && pluralText(deposits.length, t.savings.reachedDeposits, locale)].filter(Boolean).join(' ')
                : t.savings.pctRemaining.replace('{pct}', formatPercent(Math.floor(pct))).replace('{amount}', formatAmount(remaining))}
            </p>
            {goal.note && <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-lo)', margin: '6px 0 0' }}>{goal.note}</p>}
          </div>

          {!isMember && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
              <button type="button" onClick={archive} disabled={saving} aria-busy={saving} style={{ ...actionBtn, background: 'var(--aurora-violet)', color: '#fff', opacity: saving ? 0.7 : 1 }}>
                {goal.archived ? t.savings.unarchiveBtn : t.savings.archiveBtn}
              </button>
              {!goal.archived && onRaiseTarget && (
                <button type="button" onClick={onRaiseTarget} style={{ ...actionBtn, background: 'var(--aurora-glass)', color: 'var(--aurora-hi)' }}>{t.savings.raiseTarget}</button>
              )}
            </div>
          )}

          {!goal.archived && isShared && shared}

          <p style={sectionLabelStyle}>{t.savings.depositsTitle}</p>
          {depositsEl}
        </div>
      </div>
    )
  }

  return (
    <div className="dlg-overlay fade-in" style={{ zIndex: 60 }} onClick={onClose}>
      <div className="dlg dlg-in" ref={panelRef} {...dialogProps} style={{ maxWidth: 440 }} onClick={e => e.stopPropagation()}>
        {/* Header: name, state, deadline */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <div style={{ width: 42, height: 42, borderRadius: '50%', flexShrink: 0, background: `color-mix(in srgb, ${accent} 16%, transparent)`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {(() => { const Icon = SAVINGS_ICON_MAP[goal.icon ?? ''] ?? Target; return <Icon size={21} color={accent} strokeWidth={1.8} /> })()}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
              <h2 id={titleId} tabIndex={-1} style={{ margin: 0, outline: 'none', fontFamily: "'Outfit', sans-serif", fontSize: 16, fontWeight: 700, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{goal.name}</h2>
              {goal.paused && <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 700, padding: '2px 8px', borderRadius: 99, background: 'color-mix(in srgb, var(--aurora-amber) 15%, transparent)', color: 'var(--aurora-amber)', flexShrink: 0 }}>{t.savings.pausedChip}</span>}
            </div>
            <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: passed ? 'var(--aurora-amber)' : 'var(--aurora-lo)', margin: '2px 0 0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {goal.deadline
                ? passed ? t.savings.deadlinePassedLong.replace('{date}', longDate(goal.deadline)) : `${t.savings.goalUntil} ${longDate(goal.deadline)}`
                : goal.note ?? ''}
            </p>
          </div>
          <button onClick={onClose} aria-label={t.common.close}
            style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--aurora-glass)', border: '1px solid transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--aurora-hi)', cursor: 'pointer', flexShrink: 0 }}>
            <X size={16} />
          </button>
        </div>
        {goal.note && goal.deadline && <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-lo)', margin: '-6px 0 14px' }}>{goal.note}</p>}

        {/* Saved of the target, bar, percent and what is left */}
        <div style={{ fontFamily: "'Outfit', sans-serif", fontWeight: 700, fontSize: 26, color: 'var(--aurora-hi)', letterSpacing: '-0.5px' }}>
          {formatAmount(goal.savedAmount)} <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, color: 'var(--aurora-lo)', letterSpacing: 0 }}>{t.savings.ofAmount.replace('{amount}', formatAmount(goal.targetAmount))}</span>
        </div>
        <div role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} style={{ height: 8, borderRadius: 99, background: 'var(--aurora-gline)', overflow: 'hidden', margin: '8px 0 6px' }}>
          <div style={{ height: '100%', width: `${displayPct}%`, background: accent, borderRadius: 99, transition: 'width 1s cubic-bezier(0.4,0,0.2,1)' }} />
        </div>
        <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-lo)', marginBottom: 16 }}>
          {t.savings.pctRemaining.replace('{pct}', formatPercent(Math.floor(pct))).replace('{amount}', formatAmount(remaining))}
        </div>

        {/* Actions: Vložiť, then the rest as labelled buttons */}
        <div style={{ marginBottom: 20 }}>
          {depositMode ? depositInputEl : (
            <>
              <button onClick={() => setDepositMode(true)}
                style={{ width: '100%', height: 44, borderRadius: 14, background: 'var(--aurora-violet)', color: '#fff', fontSize: 14, fontWeight: 700, border: 'none', cursor: 'pointer', fontFamily: "'Outfit', sans-serif", display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <Plus size={15} strokeWidth={2.4} /> {t.savings.depositBtn}
              </button>
              {!isMember && <div style={{ display: 'grid', gridTemplateColumns: onDelete ? 'repeat(3, minmax(0, 1fr))' : 'repeat(2, minmax(0, 1fr))', gap: 6, marginTop: 6 }}>
                <button onClick={onEdit} style={secondaryBtn}>{t.common.edit}</button>
                {goal.paused ? (
                  <button onClick={handleResume} disabled={pauseLoading || !onResume} style={{ ...secondaryBtn, opacity: pauseLoading ? 0.7 : 1 }}>{t.savings.resumeBtn}</button>
                ) : (
                  <button onClick={handlePause} disabled={pauseLoading || !onPause} style={{ ...secondaryBtn, opacity: pauseLoading ? 0.7 : 1 }}>{t.savings.pauseBtn}</button>
                )}
                {onDelete && <button onClick={onDelete} style={{ ...secondaryBtn, color: 'var(--aurora-rose)' }}>{t.common.delete}</button>}
              </div>}
            </>
          )}
        </div>

        {shared}

        {/* Plán */}
        <p style={sectionLabelStyle}>{t.savings.planTitle}</p>
        <div style={{ marginBottom: 16 }}>
          {planRows.map((r, i) => {
            const Icon = r.icon
            return (
              <div key={r.label} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderTop: i > 0 ? '1px solid var(--aurora-gline)' : 'none' }}>
                <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--aurora-glass)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Icon size={15} color="var(--aurora-lo)" strokeWidth={1.8} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, color: 'var(--aurora-hi)' }}>{r.label}</div>
                  {r.sub && <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: r.subColor || 'var(--aurora-lo)', marginTop: 1 }}>{r.sub}</div>}
                </div>
                <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 13.5, fontWeight: 700, color: r.val === '—' ? 'var(--aurora-faint)' : 'var(--aurora-hi)', flexShrink: 0, whiteSpace: 'nowrap' }}>{r.val}</div>
              </div>
            )
          })}
        </div>

        {/* Vklady */}
        <p style={sectionLabelStyle}>{t.savings.depositsTitle}</p>
        {depositsEl}
      </div>
    </div>
  )
}
