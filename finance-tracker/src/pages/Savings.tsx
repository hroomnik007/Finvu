import { useState, useCallback, useEffect } from 'react'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { ChevronDown, PiggyBank, Target, Plus } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSaveFeedback } from '../hooks/useSaveFeedback'
import { CompactModal } from '../components/CompactModal'
import { SavingsDetailModal } from '../components/SavingsDetailModal'
import { GoalInvites, SharedGoalSection } from '../components/SharedGoal'
import { useAuth } from '../context/AuthContext'
import { SwipeableRow } from '../components/SwipeableRow'
import { GlassCard } from '../components/GlassCard'
import { ListSkeleton, QueryError } from '../components/QueryState'
import { HeroCard, HeroFigure, HeroLedger } from '../components/HeroCard'
import { useQuickDeposit } from '../hooks/useQuickDeposit'
import { quickAmounts } from '../utils/quickAmounts'
import { useSavings } from '../hooks/useSavings'
import { useFormatters } from '../hooks/useFormatters'
import { useIsDesktop } from '../hooks/useIsDesktop'
import { PageHead } from '../components/PageHead'
import { CountUp } from '../components/CountUp'
import { useTranslation } from '../i18n'
import { formatDateLocale } from '../utils/format'
import { pluralText } from '../utils/plural'
import { SAVINGS_ICON_MAP } from '../utils/savingsIcons'
import { listDeposits, addDeposit, deleteDeposit } from '../api/savings'
import type { SavingsGoal, Deposit } from '../types'
import AmountInput from '../components/AmountInput'
import { decimalSeparator, formatAmountInput, parseAmountInput } from '../utils/amountInput'

const PRESET_COLORS = [
  '#7C3AED', '#A78BFA', '#10B981', '#34D399', '#EF4444', '#F59E0B', '#3B82F6', '#EC4899',
]

const PRESET_ICONS = [
  '🏖️', '🚗', '🏠', '💻', '✈️', '🎓',
  '💍', '🎮', '👶', '💰', '🎁', '🏋️',
]

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '9px 12px',
  borderRadius: 10,
  border: '1px solid var(--border)',
  background: 'var(--bg3)',
  color: 'var(--text)',
  fontSize: 14,
  fontFamily: "'DM Sans', sans-serif",
  outline: 'none',
  boxSizing: 'border-box',
}

const labelStyle: React.CSSProperties = {
  fontSize: 13,
  fontWeight: 600,
  color: 'var(--text2)',
  marginBottom: 4,
  display: 'block',
}

const cardTitle: React.CSSProperties = { fontFamily: "'Outfit', sans-serif", fontSize: 16, fontWeight: 600, color: 'var(--aurora-hi)', margin: 0 }
const mutedText: React.CSSProperties = { fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-lo)', margin: '8px 0 0', lineHeight: 1.45 }
const rowName: React.CSSProperties = { fontFamily: "'Manrope', sans-serif", fontSize: 13.5, fontWeight: 600, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
const rowSub: React.CSSProperties = { fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-lo)', marginTop: 2 }
const rowAmount: React.CSSProperties = { fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 700, color: 'var(--aurora-hi)', whiteSpace: 'nowrap', flexShrink: 0 }
const newGoalBtn: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 16px', borderRadius: 99, border: 'none', background: 'var(--aurora-fill)', color: 'var(--aurora-on-fill)', fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }

function daysUntil(deadline: string): number {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const target = new Date(deadline)
  target.setHours(0, 0, 0, 0)
  return Math.round((target.getTime() - today.getTime()) / 86400000)
}

/** What has to be put aside each month to reach the goal by its deadline (Finvu
 *  makes no automatic transfers). Past the deadline it is the whole remainder. */
function goalMonthly(goal: SavingsGoal): number {
  if (!goal.deadline) return 0
  const today = new Date()
  const deadline = new Date(goal.deadline)
  const ml = Math.max(1, (deadline.getFullYear() - today.getFullYear()) * 12 + (deadline.getMonth() - today.getMonth()))
  return Math.max(0, goal.targetAmount - goal.savedAmount) / ml
}

/** Not paused, not reached, deadline today or later: counts in "Odporúčaný vklad". */
function needsDeposit(goal: SavingsGoal): boolean {
  return !goal.paused && goal.savedAmount < goal.targetAmount && !!goal.deadline && daysUntil(goal.deadline) >= 0
}

const canDeposit = (goal: SavingsGoal) => !goal.paused && goal.savedAmount < goal.targetAmount

export function SavingsPage({ openAddTrigger }: { openAddTrigger?: number }) {
  const { goals, archivedGoals, isLoading: listLoading, isError: listError, refetch: listRetry, addGoal, updateGoal, deleteGoal, pauseGoal, resumeGoal, archiveGoal, reload: reloadGoals } = useSavings()
  const listFailed = listError && goals.length + archivedGoals.length === 0
  const { formatAmount, formatAmountParts, formatPercent } = useFormatters()
  const { t, locale } = useTranslation()
  const { user } = useAuth()
  const feedback = useSaveFeedback()

  const [view, setView] = useState<'list' | 'detail' | 'edit'>('list')
  const [selectedGoal, setSelectedGoal] = useState<SavingsGoal | null>(null)
  const [deposits, setDeposits] = useState<Deposit[]>([])

  const [formName, setFormName] = useState('')
  const [formTarget, setFormTarget] = useState('')
  const [formSaved, setFormSaved] = useState('')
  const [formDeadline, setFormDeadline] = useState('')
  const [formIcon, setFormIcon] = useState('🎯')
  const [formColor, setFormColor] = useState('#7C3AED')
  const [formNote, setFormNote] = useState('')
  const [saving, setSaving] = useState(false)
  // "Zvýšiť cieľovú sumu" opens the edit form right in that field
  const [focusTarget, setFocusTarget] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)

  useEffect(() => {
    if (openAddTrigger) openAdd()
  }, [openAddTrigger])

  const [initialGoalId] = useState(() => {
    const params = window.location.hash.split('?')[1] ?? ''
    return new URLSearchParams(params).get('id')
  })

  useEffect(() => {
    if (!initialGoalId || goals.length + archivedGoals.length === 0) return
    const goal = [...goals, ...archivedGoals].find(g => g.id === initialGoalId)
    if (goal && view === 'list') openDetail(goal)
  }, [goals, archivedGoals]) // eslint-disable-line react-hooks/exhaustive-deps

  // A goal just joined from an invitation opens (the accept already refetched the list)
  const qc = useQueryClient()
  const openJoined = (goalId: string) => {
    const goal = qc.getQueryData<SavingsGoal[]>(['savings'])?.find(g => g.id === goalId)
    if (goal) openDetail(goal)
  }

  // The detail shows the live sharing state (an invite or a leave refetches the list)
  const detailGoal = selectedGoal ? { ...selectedGoal, sharing: [...goals, ...archivedGoals].find(g => g.id === selectedGoal.id)?.sharing ?? selectedGoal.sharing } : null

  const totalSaved = goals.reduce((s, g) => s + g.savedAmount, 0)
  const totalTarget = goals.reduce((s, g) => s + g.targetAmount, 0)
  const goalCount = goals.length
  const overallPct = totalTarget > 0 ? Math.round(totalSaved / totalTarget * 100) : 0
  // S1: the month's suggested deposit (goals with a future deadline) and the
  // latest deposits across all goals
  const recommendedTotal = goals.filter(needsDeposit).reduce((sum, g) => sum + goalMonthly(g), 0)
  const thisMonth = t.dashboard.monthsIn[new Date().getMonth()]
  const recommendedTitle = t.savings.recommendedIn.replace('{month}', thisMonth)
  const depositsKey = goals.map(g => `${g.id}:${g.savedAmount}`).join(',')
  const { data: recentDeposits = [] } = useQuery({
    queryKey: ['savingsDepositsAll', depositsKey],
    enabled: goals.length > 0,
    queryFn: async () => {
      const lists = await Promise.all(goals.filter(g => g.id).map(async g => (await listDeposits(g.id!)).map(d => ({ ...d, goal: g }))))
      return lists.flat().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5)
    },
  })

  const { deposit, busy } = useQuickDeposit(reloadGoals)

  function openAdd() {
    setFocusTarget(false)
    setSelectedGoal(null)
    setFormName('')
    setFormTarget('')
    setFormSaved('0')
    setFormDeadline('')
    setFormIcon('🎯')
    setFormColor('#7C3AED')
    setFormNote('')
    setView('edit')
  }

  async function openDetail(goal: SavingsGoal) {
    setSelectedGoal(goal)
    setView('detail')
    if (goal.id) window.location.hash = `savings?id=${goal.id}`
    if (goal.id) {
      try { setDeposits(await listDeposits(goal.id)) } catch { setDeposits([]) }
    }
  }

  async function handleDeposit(amount: number) {
    if (!selectedGoal?.id) return
    const goalId = selectedGoal.id
    const { goal: updated, deposit } = await addDeposit(goalId, amount)
    setDeposits(prev => [deposit, ...prev])
    setSelectedGoal(prev => prev ? { ...prev, savedAmount: updated.savedAmount } : null)
    void reloadGoals()
    // A deposit is its own row, so undo simply deletes that row.
    feedback.saved(async () => {
      const after = await deleteDeposit(goalId, deposit.id)
      setDeposits(prev => prev.filter(d => d.id !== deposit.id))
      setSelectedGoal(prev => prev?.id === goalId ? { ...prev, savedAmount: after.savedAmount } : prev)
      void reloadGoals()
    })
  }

  async function handleDeleteDeposit(depositId: string) {
    if (!selectedGoal?.id) return
    const updated = await deleteDeposit(selectedGoal.id, depositId)
    setDeposits(prev => prev.filter(d => d.id !== depositId))
    setSelectedGoal(prev => prev ? { ...prev, savedAmount: updated.savedAmount } : null)
    void reloadGoals()
  }

  function openEdit(goal: SavingsGoal, atTarget = false) {
    setFocusTarget(atTarget)
    setSelectedGoal(goal)
    setFormName(goal.name)
    setFormTarget(formatAmountInput(goal.targetAmount, decimalSeparator(locale)))
    setFormSaved(formatAmountInput(goal.savedAmount, decimalSeparator(locale)))
    setFormDeadline(goal.deadline ?? '')
    setFormIcon(goal.icon ?? '🎯')
    setFormColor(goal.color ?? '#7C3AED')
    setFormNote(goal.note ?? '')
    setView('edit')
  }

  function closeEdit() {
    if (selectedGoal) {
      setView('detail')
    } else {
      setView('list')
    }
  }

  function closeDetail() {
    setSelectedGoal(null)
    setView('list')
    window.location.hash = 'savings'
  }

  const handleSave = useCallback(async () => {
    const targetNum = (parseAmountInput(formTarget) ?? NaN)
    if (!formName.trim() || isNaN(targetNum) || targetNum <= 0) return
    const savedNum = parseAmountInput(formSaved) ?? 0
    setSaving(true)
    try {
      const payload: Omit<SavingsGoal, 'id'> = {
        name: formName.trim(),
        targetAmount: targetNum,
        savedAmount: Math.max(0, savedNum),
        deadline: formDeadline || null,
        icon: formIcon,
        color: formColor,
        note: formNote.trim() || undefined,
      }
      if (selectedGoal?.id) {
        await updateGoal(selectedGoal.id, payload)
        setSelectedGoal({ ...selectedGoal, ...payload })
        setView('detail')
      } else {
        await addGoal(payload)
        setView('list')
      }
      feedback.saved()
    } catch {
      feedback.failed()
    } finally {
      setSaving(false)
    }
  }, [formName, formTarget, formSaved, formDeadline, formIcon, formColor, formNote, selectedGoal, addGoal, updateGoal, feedback])

  // Deleting a goal removes its deposits too, so it asks first (Finvu dialog,
  // not window.confirm). No undo: the server can't restore the deposits.
  const [goalToDelete, setGoalToDelete] = useState<SavingsGoal | null>(null)
  const confirmDeleteGoal = useCallback(async () => {
    const goal = goalToDelete
    if (!goal?.id) return
    await deleteGoal(goal.id)
    setGoalToDelete(null)
    if (selectedGoal?.id === goal.id) { setSelectedGoal(null); setView('list'); window.location.hash = 'savings' }
  }, [goalToDelete, deleteGoal, selectedGoal])

  const handlePause = useCallback(async () => {
    if (!selectedGoal?.id) return
    await pauseGoal(selectedGoal.id)
    setSelectedGoal(prev => prev ? { ...prev, paused: true } : null)
  }, [selectedGoal, pauseGoal])

  const handleResume = useCallback(async () => {
    if (!selectedGoal?.id) return
    await resumeGoal(selectedGoal.id)
    setSelectedGoal(prev => prev ? { ...prev, paused: false } : null)
  }, [selectedGoal, resumeGoal])

  // The archive only tidies the list: the money and the deposits stay
  const handleArchive = async (archived: boolean) => {
    const goal = selectedGoal
    if (!goal?.id) return
    const id = goal.id
    try {
      await archiveGoal(id, archived)
      closeDetail()
      feedback.saved(() => archiveGoal(id, !archived))
    } catch (err) {
      feedback.failed(err)
    }
  }

  const form = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '0 0 8px' }}>
      {/* Icon row */}
      <div>
        <label style={labelStyle}>{t.savings.iconLabel}</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {PRESET_ICONS.map((icon, i) => {
            const Icon = SAVINGS_ICON_MAP[icon] ?? Target
            const selected = formIcon === icon
            return (
              <button
                key={icon}
                type="button"
                aria-label={t.common.iconOption.replace('{n}', String(i + 1))}
                aria-pressed={selected}
                onClick={() => setFormIcon(icon)}
                style={{
                  width: 38, height: 38, borderRadius: 10,
                  border: selected ? '2px solid var(--violet)' : '1px solid var(--border)',
                  background: selected ? 'color-mix(in srgb, var(--aurora-violet) 12%, transparent)' : 'var(--bg3)',
                  cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}
              >
                <Icon size={17} color={selected ? 'var(--violet)' : 'var(--text2)'} strokeWidth={1.8} />
              </button>
            )
          })}
        </div>
      </div>

      {/* Name */}
      <div>
        <label style={labelStyle}>{t.savings.nameLabel}</label>
        <input
          style={inputStyle}
          value={formName}
          onChange={e => setFormName(e.target.value)}
          placeholder={t.savings.namePlaceholder}
          maxLength={100}
        />
      </div>

      {/* Target + Saved amounts */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div>
          <label style={labelStyle}>{t.savings.targetAmount} (€)</label>
          <AmountInput
            style={inputStyle}
            data-autofocus={focusTarget || undefined}
            value={formTarget}
            onValueChange={setFormTarget}
            placeholder="1000"
          />
        </div>
        <div>
          <label style={labelStyle}>{t.savings.savedAmount} (€)</label>
          <AmountInput
            style={inputStyle}
            value={formSaved}
            onValueChange={setFormSaved}
            placeholder="0"
          />
        </div>
      </div>

      {/* Deadline */}
      <div>
        <label style={labelStyle}>{t.savings.deadline} <span style={{ color: 'var(--text3)', fontWeight: 400 }}>{t.savings.deadlineOptional}</span></label>
        <input
          style={inputStyle}
          type="date"
          value={formDeadline}
          onChange={e => setFormDeadline(e.target.value)}
        />
      </div>

      {/* Color */}
      <div>
        <label style={labelStyle}>{t.savings.colorLabel}</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {PRESET_COLORS.map(c => (
            <button
              key={c}
              onClick={() => setFormColor(c)}
              style={{
                width: 28, height: 28, borderRadius: '50%', background: c, border: 'none', cursor: 'pointer',
                outline: formColor === c ? `2px solid var(--text)` : 'none',
                outlineOffset: 2,
              }}
            />
          ))}
        </div>
      </div>

      {/* Note */}
      <div>
        <label style={labelStyle}>{t.savings.noteLabel} <span style={{ color: 'var(--text3)', fontWeight: 400 }}>{t.savings.noteOptional}</span></label>
        <textarea
          style={{ ...inputStyle, minHeight: 44, resize: 'vertical' }}
          value={formNote}
          onChange={e => setFormNote(e.target.value)}
          placeholder=""
          maxLength={500}
        />
      </div>
    </div>
  )

  const saveDisabled = !formName.trim() || !((parseAmountInput(formTarget) ?? 0) > 0)

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ flex: 1, overflowY: 'auto', paddingBottom: 'var(--page-pad-bottom)' }}>
      <PageHead top={0} side={0} summary={listLoading || listFailed ? undefined : formatAmount(totalSaved)} />
      <div style={{ padding: `20px calc(20px + var(--page-inset, 0px))`, minHeight: '100%' }}>

        <div className="savings-layout">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
        <GoalInvites onJoined={openJoined} />
        {/* Hero: saved of the target, the bar under the whole row (H1) */}
        <HeroCard variant="savings">
          <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-hi)', fontWeight: 600, marginBottom: 8 }}>
            {t.savings.totalSavingsLabel} · {pluralText(goalCount, t.savings.activeGoals, locale)}
          </div>
          <HeroLedger
            figure={<CountUp value={totalSaved}>{v => <HeroFigure main={formatAmountParts(v).main} rest={formatAmountParts(v).rest} />}</CountUp>}
            sub={totalTarget > 0 ? <>{t.savings.ofAmount.replace('{amount}', formatAmount(totalTarget))} · <b>{formatPercent(Math.min(overallPct, 100))}</b></> : undefined}
            segments={totalTarget > 0 ? [
              { value: totalSaved, color: 'var(--aurora-save)' },
              { value: Math.max(0, totalTarget - totalSaved), color: 'color-mix(in srgb, var(--aurora-hi) 14%, transparent)' },
            ] : undefined}
            cells={[
              { key: 'rec', label: recommendedTitle, value: formatAmount(recommendedTotal) },
              { key: 'left', label: t.savings.remainingLabel, value: formatAmount(Math.max(0, totalTarget - totalSaved)) },
            ]}
          />
        </HeroCard>

        {/* Goals: one row each, the full width of the column */}
        {listLoading ? <ListSkeleton /> : listFailed ? <QueryError onRetry={listRetry} /> : goals.length === 0 ? (
          <GlassCard radius={22} style={{ textAlign: 'center', padding: '48px 24px' }}>
            <PiggyBank size={40} color="var(--aurora-faint)" style={{ marginBottom: 12 }} />
            <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 16, fontWeight: 700, color: 'var(--aurora-hi)', margin: '0 0 6px' }}>{t.savings.noGoals}</p>
            <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', margin: '0 0 16px' }}>{t.savings.noGoalsSubtitle}</p>
            <button type="button" onClick={openAdd} style={newGoalBtn}><Plus size={14} strokeWidth={2.4} />{t.savings.newGoal}</button>
          </GlassCard>
        ) : (
          <GlassCard radius={22} style={{ padding: '14px 16px 6px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 4 }}>
              <h2 style={cardTitle}>{t.savings.goalsTitle}</h2>
              <button type="button" onClick={openAdd} style={newGoalBtn}><Plus size={14} strokeWidth={2.4} />{t.savings.newGoal}</button>
            </div>
            {goals.map((goal, i) => (
              <div key={goal.id} style={{ borderTop: i > 0 ? '1px solid var(--aurora-gline)' : 'none' }}>
                <SwipeableRow onDelete={() => setGoalToDelete(goal)} radius={12}>
                  <GoalRow goal={goal} onClick={() => openDetail(goal)} onDeposit={canDeposit(goal) ? amount => deposit(goal, amount) : undefined} busy={busy} />
                </SwipeableRow>
              </div>
            ))}
          </GlassCard>
        )}
        {archivedGoals.length > 0 && (
          <GlassCard radius={22} style={{ padding: '4px 16px' }}>
            <button type="button" onClick={() => setArchiveOpen(o => !o)} aria-expanded={archiveOpen} className="fold-btn">
              <span style={cardTitle}>{t.savings.archivedTitle}</span>
              <span className="fold-count">{archivedGoals.length}</span>
              <ChevronDown size={16} aria-hidden style={{ transform: archiveOpen ? 'rotate(180deg)' : 'none' }} />
            </button>
            {archiveOpen && archivedGoals.map(goal => (
              <div key={goal.id} style={{ borderTop: '1px solid var(--aurora-gline)' }}>
                <GoalRow goal={goal} onClick={() => openDetail(goal)} />
              </div>
            ))}
          </GlassCard>
        )}
        </div>

        {/* Right on desktop, under the goals on the phone */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          <GlassCard radius={22} style={{ padding: '14px 16px' }}>
            <h2 style={cardTitle}>{t.savings.latestDeposits}</h2>
            {recentDeposits.length === 0 ? (
              <p style={mutedText}>{t.savings.recentEmpty}</p>
            ) : recentDeposits.map((d, i) => (
              <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0', borderTop: i > 0 ? '1px solid var(--aurora-gline)' : 'none' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={rowName}>{d.goal.name}</div>
                  <div style={rowSub}>{formatDateLocale(d.date, locale, { day: 'numeric', month: 'numeric', year: 'numeric' })}</div>
                </div>
                <span style={{ ...rowAmount, color: 'var(--aurora-emerald)' }}>+{formatAmount(d.amount)}</span>
              </div>
            ))}
          </GlassCard>
        </div>
        </div>
      </div>
      </div>


      <ConfirmDialog
        open={goalToDelete !== null}
        message={t.savings.deleteConfirm}
        detail={goalToDelete?.name}
        onConfirm={confirmDeleteGoal}
        onCancel={() => setGoalToDelete(null)}
      />

      <SavingsDetailModal
        goal={view === 'detail' ? detailGoal : null}
        currentUserId={user?.id}
        shared={detailGoal ? <SharedGoalSection goal={detailGoal} onLeft={closeDetail} /> : null}
        deposits={deposits}
        onClose={closeDetail}
        onEdit={() => { if (selectedGoal) openEdit(selectedGoal) }}
        onDelete={selectedGoal && detailGoal?.sharing?.role !== 'member' ? () => setGoalToDelete(selectedGoal) : undefined}
        onDeposit={handleDeposit}
        onDeleteDeposit={handleDeleteDeposit}
        onPause={handlePause}
        onResume={handleResume}
        onArchive={handleArchive}
        onRaiseTarget={() => { if (selectedGoal) openEdit(selectedGoal, true) }}
        formatAmount={formatAmount}
      />

      <CompactModal
        open={view === 'edit'}
        onClose={closeEdit}
        icon={PiggyBank}
        iconColor="var(--aurora-violet)"
        iconBg="color-mix(in srgb, var(--aurora-violet) 16%, transparent)"
        title={selectedGoal ? t.savings.editTitle : t.savings.addTitle}
        submitLabel={selectedGoal ? t.common.saveChanges : t.fab.saveSavings}
        onSubmit={handleSave}
        submitDisabled={saveDisabled}
        submitting={saving}
      >
        {form}
      </CompactModal>
    </div>
  )
}


/** One goal in the "Ciele" list: icon, name with its state, bar, amounts and,
 *  while the deadline is ahead, what is needed each month. */
function GoalRow({ goal, onClick, onDeposit, busy }: {
  goal: SavingsGoal
  onClick: () => void
  /** Shows "+": a deposit right here, without opening the goal */
  onDeposit?: (amount: number) => Promise<boolean>
  busy?: boolean
}) {
  const [depositing, setDepositing] = useState(false)
  // null = the ready sums, text = an own one being typed
  const [own, setOwn] = useState<string | null>(null)
  const { t, locale } = useTranslation()
  const { formatAmount, formatAmountWhole, formatPercent } = useFormatters()
  const pct = goal.targetAmount > 0 ? Math.min(100, (goal.savedAmount / goal.targetAmount) * 100) : 0
  const done = goal.savedAmount >= goal.targetAmount && goal.targetAmount > 0
  const passed = !done && !!goal.deadline && daysUntil(goal.deadline) < 0
  const missing = Math.max(0, goal.targetAmount - goal.savedAmount)
  const accent = goal.color ?? 'var(--aurora-violet)'
  const Icon = SAVINGS_ICON_MAP[goal.icon ?? ''] ?? Target
  const short = (d: string) => formatDateLocale(d, locale, { day: 'numeric', month: 'numeric' })
  const chip = (text: string, color: string) => (
    <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 700, padding: '2px 8px', borderRadius: 99, background: `color-mix(in srgb, ${color} 15%, transparent)`, color, whiteSpace: 'nowrap', flexShrink: 0 }}>{text}</span>
  )
  const state = done ? chip(t.savings.doneChip, 'var(--aurora-emerald)')
    : goal.paused ? chip(t.savings.pausedChip, 'var(--aurora-amber)')
    : passed ? chip(t.savings.deadlinePassedOn.replace('{date}', short(goal.deadline!)), 'var(--aurora-amber)')
    : goal.deadline ? <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-lo)', whiteSpace: 'nowrap' }}>{t.savings.dueOn.replace('{date}', short(goal.deadline))}</span>
    : null
  const sub = [`${formatAmount(goal.savedAmount)} ${t.savings.ofAmount.replace('{amount}', formatAmount(goal.targetAmount))}`, !done ? t.savings.missing.replace('{amount}', formatAmount(missing)) : ''].filter(Boolean).join(' · ')
  const ownAmount = parseAmountInput(own ?? '') ?? 0
  const isDesktop = useIsDesktop()
  const compact = (n: number) => (Number.isInteger(n) ? formatAmountWhole(n) : formatAmount(n))
  const missingWord = t.savings.missing.split('{amount}')
  const monthlyWord = t.savings.perMonth.split('{amount}')
  const put = async (amount: number) => { if (onDeposit && await onDeposit(amount)) { setOwn(null); setDepositing(false) } }
  const aria = (amount: string) => t.savings.quickAria.replace('{amount}', amount).replace('{name}', goal.name)
  return (
    <div>
      <div className="goal-row" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <button type="button" onClick={onClick} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left', font: 'inherit', color: 'inherit' }}>
          <span style={{ width: 40, height: 40, borderRadius: 13, background: `color-mix(in srgb, ${accent} 16%, transparent)`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Icon size={18} color={accent} strokeWidth={1.8} aria-hidden />
          </span>
          <span style={{ flex: 1, minWidth: 0, display: 'block' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '2px 8px', flexWrap: 'wrap', flex: 1, minWidth: 0 }}>
                <span style={{ ...rowName, fontSize: 14, minWidth: 0 }}>{goal.name}</span>
                {goal.sharing?.members?.some(m => m.status === 'accepted') && chip(t.savings.sharedChip, 'var(--aurora-cyan)')}
                {(isDesktop || done || goal.paused || passed) && state}
              </span>
              <span style={{ ...rowAmount, fontSize: 16, fontWeight: 600 }}>{formatPercent(done ? 100 : Math.floor(pct))}</span>
            </span>
            <span style={{ display: 'block', height: 10, borderRadius: 99, background: 'var(--aurora-track)', overflow: 'hidden', margin: '7px 0 6px' }}>
              <span style={{ display: 'block', height: '100%', width: `${pct}%`, background: done ? 'var(--aurora-emerald)' : accent, borderRadius: 99 }} />
            </span>
            {/* Phone (M6): saved left, missing right; under it the deadline and the sum a month */}
            {!isDesktop ? (
              <>
                <span className="goal-line"><span>{compact(goal.savedAmount)} {t.savings.ofAmount.replace('{amount}', compact(goal.targetAmount))}</span>{!done && <span>{missingWord[0]}<b>{compact(missing)}</b>{missingWord[1]}</span>}</span>
                {!done && !goal.paused && !passed && goal.deadline && (
                  <span className="goal-line"><span>{t.savings.dueOn.replace('{date}', short(goal.deadline))}</span>{needsDeposit(goal) && <span>{monthlyWord[0]}<b>{formatAmount(goalMonthly(goal))}</b>{monthlyWord[1]}</span>}</span>
                )}
              </>
            ) : <span style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '0 12px' }}>
              <span style={{ ...rowSub, marginTop: 0 }}>{sub}</span>
              {needsDeposit(goal) && <span style={{ ...rowSub, marginTop: 0 }}>{t.savings.neededMonthly} <b style={{ color: 'var(--aurora-hi)' }}>{formatAmount(goalMonthly(goal))}</b></span>}
            </span>}
          </span>
        </button>
        {onDeposit && (
          <button type="button" className="goal-plus" aria-expanded={depositing} aria-label={t.savings.depositTo.replace('{name}', goal.name)} onClick={() => { setDepositing(d => !d); setOwn(null) }}>
            <Plus size={20} aria-hidden style={{ transform: depositing ? 'rotate(45deg)' : 'none', transition: 'transform .2s' }} />
          </button>
        )}
      </div>
      {onDeposit && depositing && (own === null ? (
        <div className="goal-sums">
          {quickAmounts(missing, needsDeposit(goal) ? goalMonthly(goal) : 0).map(a => {
            const text = Number.isInteger(a) ? formatAmountWhole(a) : formatAmount(a)
            return <button key={a} type="button" className="soft-pill" disabled={busy} aria-label={aria(text)} onClick={() => void put(a)}>+{text}</button>
          })}
          <button type="button" className="soft-pill" disabled={busy} onClick={() => setOwn('')}>{t.savings.otherAmount}</button>
        </div>
      ) : (
        <form className="goal-sums" onSubmit={e => { e.preventDefault(); if (ownAmount > 0) void put(ownAmount) }}>
          <AmountInput autoFocus aria-label={t.savings.depositPlaceholder} placeholder="0" value={own} onValueChange={setOwn} className="goal-own" />
          <button type="submit" className="soft-pill is-filled" disabled={busy || ownAmount <= 0}>{t.savings.depositBtn}</button>
        </form>
      ))}
    </div>
  )
}
