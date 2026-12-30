// Shared savings goal (N4): the invitation card at the top of Sporenie and the
// "Sporíte spolu" block in a goal's detail. The owner invites members of their
// household; an accepted member sees the goal and deposits, only the owner edits it.
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Target, Users } from 'lucide-react'
import { acceptGoalInvite, declineGoalInvite, inviteToGoal, listGoalInvites, removeGoalMember } from '../api/savings'
import { useAuth } from '../context/AuthContext'
import { useHousehold } from '../hooks/useHousehold'
import { useFormatters } from '../hooks/useFormatters'
import { useTranslation } from '../i18n'
import { showErrorToast, showToast } from '../lib/toastStore'
import { apiErrorMessage } from '../utils/apiError'
import type { SavingsGoal } from '../types'
import { SAVINGS_ICON_MAP } from '../utils/savingsIcons'
import { formatDateLocale } from '../utils/format'
import { GlassCard } from './GlassCard'
import { MemberAvatar } from './MemberAvatar'

const GOAL_INVITES_KEY = ['goalInvites'] as const

const font = "'Manrope', sans-serif"
const primaryBtn: React.CSSProperties = { height: 36, padding: '0 16px', borderRadius: 11, border: 'none', background: 'var(--aurora-fill)', color: 'var(--aurora-on-fill)', fontFamily: "'Outfit', sans-serif", fontSize: 13, fontWeight: 700, cursor: 'pointer' }
const quietBtn: React.CSSProperties = { height: 36, padding: '0 14px', borderRadius: 11, border: 'none', background: 'var(--aurora-glass)', color: 'var(--aurora-hi)', fontFamily: font, fontSize: 13, fontWeight: 600, cursor: 'pointer' }

/** Invitations waiting for the signed-in user; accepting opens the goal. */
export function GoalInvites({ onJoined }: { onJoined: (goalId: string) => void }) {
  const { t } = useTranslation()
  const { formatAmount } = useFormatters()
  const { refreshUser } = useAuth()
  const qc = useQueryClient()
  const [busy, setBusy] = useState<string | null>(null)
  const { data: invites = [] } = useQuery({ queryKey: GOAL_INVITES_KEY, queryFn: listGoalInvites })
  if (!invites.length) return null

  const answer = async (goalId: string, goalName: string, accept: boolean) => {
    setBusy(goalId)
    try {
      if (accept) await acceptGoalInvite(goalId)
      else await declineGoalInvite(goalId)
      await Promise.all([
        qc.invalidateQueries({ queryKey: GOAL_INVITES_KEY }),
        qc.invalidateQueries({ queryKey: ['savings'] }),
        accept ? refreshUser() : Promise.resolve(),
      ])
      if (accept) { showToast(t.savings.joinedToast.replace('{goal}', goalName)); onJoined(goalId) }
    } catch (err) {
      showErrorToast(apiErrorMessage(err, t.common.loadFailed, t))
      await qc.invalidateQueries({ queryKey: GOAL_INVITES_KEY })
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      {invites.map(inv => (
        <GlassCard key={inv.goalId} radius={20} style={{ padding: 16, borderColor: 'color-mix(in srgb, var(--aurora-violet) 45%, transparent)' }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <span aria-hidden style={{ width: 36, height: 36, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center', background: 'color-mix(in srgb, var(--aurora-violet) 16%, transparent)', color: 'var(--aurora-violet)' }}>
              <Users size={17} />
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ margin: 0, fontFamily: "'Outfit', sans-serif", fontSize: 15, fontWeight: 650, color: 'var(--aurora-hi)' }}>
                {t.savings.inviteCardTitle.replace('{name}', inv.fromName).replace('{goal}', inv.name)}
              </p>
              <p style={{ margin: '3px 0 0', fontFamily: font, fontSize: 13, color: 'var(--aurora-lo)' }}>
                {formatAmount(inv.savedAmount)} {t.savings.ofAmount.replace('{amount}', formatAmount(inv.targetAmount))}
              </p>
              <p style={{ margin: '6px 0 0', fontFamily: font, fontSize: 13, color: 'var(--aurora-lo)', lineHeight: 1.45 }}>{t.savings.inviteCardDesc}</p>
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button type="button" disabled={busy === inv.goalId} onClick={() => answer(inv.goalId, inv.name, true)} style={{ ...primaryBtn, opacity: busy === inv.goalId ? 0.6 : 1 }}>{t.savings.acceptInvite}</button>
                <button type="button" disabled={busy === inv.goalId} onClick={() => answer(inv.goalId, inv.name, false)} style={quietBtn}>{t.savings.declineInvite}</button>
              </div>
            </div>
          </div>
        </GlassCard>
      ))}
    </>
  )
}

/** "Sporíte spolu": who is in the goal and what each deposited; invite / cancel / leave. */
export function SharedGoalSection({ goal, onLeft }: { goal: SavingsGoal; onLeft: () => void }) {
  const { t } = useTranslation()
  const { formatAmount } = useFormatters()
  const { user } = useAuth()
  const { members: household } = useHousehold()
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  // SC1: the owner removes a member who already accepted, after a confirmation
  const [confirmRemove, setConfirmRemove] = useState<{ userId: string; name: string } | null>(null)
  if (!goal.id || !user) return null

  const sharing = goal.sharing ?? { role: 'owner' as const }
  const isOwner = sharing.role === 'owner'
  const members = sharing.members ?? []
  const contributed = (userId: string) => sharing.contributions?.find(c => c.userId === userId)?.amount ?? 0
  const candidates = isOwner ? household.filter(m => m.id !== user.id && !members.some(x => x.userId === m.id)) : []
  // Nothing to show: an own goal with nobody to invite
  if (isOwner && !members.length && !candidates.length) return null

  const run = async (fn: () => Promise<void>, done?: string) => {
    setBusy(true)
    try {
      await fn()
      await qc.invalidateQueries({ queryKey: ['savings'] })
      if (done) showToast(done)
    } catch (err) {
      showErrorToast(apiErrorMessage(err, t.common.loadFailed, t))
    } finally {
      setBusy(false)
    }
  }

  const people = sharing.owner ? [{ ...sharing.owner, status: 'owner' as const }, ...members] : []
  const sectionLabel: React.CSSProperties = { fontFamily: "'Outfit', sans-serif", fontSize: 14, color: 'var(--aurora-hi)', fontWeight: 600, margin: '0 0 4px' }

  return (
    <div style={{ marginBottom: 16 }}>
      <p style={sectionLabel}>{t.savings.sharedTitle}</p>
      {!members.length && <p style={{ fontFamily: font, fontSize: 13, color: 'var(--aurora-lo)', margin: '0 0 10px', lineHeight: 1.45 }}>{t.savings.sharedHint}</p>}
      {people.map((p, i) => (
        <div key={p.userId} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderTop: i > 0 ? '1px solid var(--aurora-gline)' : 'none' }}>
          <MemberAvatar userId={p.userId} userName={p.name} avatarUrl={p.avatarUrl} size={32} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: font, fontSize: 13, fontWeight: 600, color: 'var(--aurora-hi)' }}>{p.name}</div>
            <div style={{ fontFamily: font, fontSize: 13, color: p.status === 'pending' ? 'var(--aurora-amber)' : 'var(--aurora-lo)', marginTop: 1 }}>
              {p.status === 'owner' ? t.savings.ownerRole : p.status === 'pending' ? t.savings.invitePending : t.savings.memberRole}
            </div>
          </div>
          {p.status === 'pending' && isOwner ? (
            <button type="button" disabled={busy} onClick={() => run(() => removeGoalMember(goal.id!, p.userId))} style={{ ...quietBtn, height: 30, fontSize: 13 }}>{t.savings.cancelInvite}</button>
          ) : p.status !== 'pending' && (
            <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 13.5, fontWeight: 700, color: 'var(--aurora-hi)', whiteSpace: 'nowrap' }}>{formatAmount(contributed(p.userId))}</span>
          )}
          {isOwner && p.status === 'accepted' && (
            <button type="button" disabled={busy} onClick={() => setConfirmRemove({ userId: p.userId, name: p.name })} style={{ ...quietBtn, height: 30, fontSize: 13 }}>{t.savings.removeMember}</button>
          )}
        </div>
      ))}
      {confirmRemove && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <span style={{ fontFamily: font, fontSize: 13, color: 'var(--aurora-lo)', flex: '1 1 180px' }}>{t.savings.removeMemberConfirm.replace('{name}', confirmRemove.name)}</span>
          <button type="button" disabled={busy} onClick={() => run(async () => { await removeGoalMember(goal.id!, confirmRemove.userId); setConfirmRemove(null) })} style={{ ...quietBtn, color: 'var(--aurora-rose)' }}>{t.common.yes}</button>
          <button type="button" onClick={() => setConfirmRemove(null)} style={quietBtn}>{t.common.no}</button>
        </div>
      )}
      {candidates.length > 0 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: people.length ? 8 : 0 }}>
          {candidates.map(m => (
            <button key={m.id} type="button" disabled={busy}
              onClick={() => run(() => inviteToGoal(goal.id!, m.id), t.savings.inviteSentToast.replace('{name}', m.name))}
              style={{ ...quietBtn, display: 'inline-flex', alignItems: 'center', gap: 8, paddingLeft: 6, opacity: busy ? 0.6 : 1 }}>
              <MemberAvatar userId={m.id} userName={m.name} avatarUrl={m.avatar_url} size={24} />
              {m.name}
              <span style={{ color: 'var(--aurora-violet-text)', fontWeight: 700 }}>{t.savings.inviteMember}</span>
            </button>
          ))}
        </div>
      )}
      {!isOwner && (
        confirmLeave ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            <span style={{ fontFamily: font, fontSize: 13, color: 'var(--aurora-lo)', flex: '1 1 180px' }}>{t.savings.leaveConfirm}</span>
            <button type="button" disabled={busy} onClick={() => run(async () => { await removeGoalMember(goal.id!, user.id); onLeft() })} style={{ ...quietBtn, color: 'var(--aurora-rose)' }}>{t.common.yes}</button>
            <button type="button" onClick={() => setConfirmLeave(false)} style={quietBtn}>{t.common.no}</button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirmLeave(true)} style={{ ...quietBtn, marginTop: 8, color: 'var(--aurora-rose)' }}>{t.savings.leaveGoal}</button>
        )
      )}
    </div>
  )
}

/** N5: shared goals on Domácnosť, only when one exists; the bar shows who put in what. */
export function SharedGoalsCard({ goals, colorOf }: { goals: SavingsGoal[]; colorOf: (userId: string) => string }) {
  const { t, locale } = useTranslation()
  const { formatAmount } = useFormatters()
  const shared = goals.filter(g => g.id && g.sharing?.members?.some(m => m.status === 'accepted'))
  if (!shared.length) return null
  return (
    <GlassCard radius={20}>
      <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', margin: '0 0 4px' }}>{t.savings.sharedGoalsTitle}</p>
      {shared.map((g, i) => {
        const s = g.sharing!
        const people = [s.owner, ...(s.members ?? []).filter(m => m.status === 'accepted')].filter((p): p is NonNullable<typeof p> => !!p)
        const parts = people.map(p => ({ ...p, amount: s.contributions?.find(c => c.userId === p.userId)?.amount ?? 0 }))
        // Money put in when the goal was created has no depositor
        const other = Math.max(0, g.savedAmount - parts.reduce((sum, p) => sum + p.amount, 0))
        const scale = Math.max(g.targetAmount, g.savedAmount, 1)
        const Icon = SAVINGS_ICON_MAP[g.icon ?? ''] ?? Target
        const accent = g.color ?? 'var(--aurora-violet)'
        const sub = [`${formatAmount(g.savedAmount)} ${t.savings.ofAmount.replace('{amount}', formatAmount(g.targetAmount))}`,
          ...(g.deadline ? [t.savings.dueOn.replace('{date}', formatDateLocale(g.deadline, locale, { day: 'numeric', month: 'numeric', year: 'numeric' }))] : [])].join(' · ')
        return (
          <button key={g.id} type="button" onClick={() => { window.location.hash = `savings?id=${g.id}` }}
            style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', borderTop: i > 0 ? '1px solid var(--aurora-gline)' : 'none', background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left', font: 'inherit', color: 'inherit' }}>
            <span style={{ width: 36, height: 36, borderRadius: '50%', background: `color-mix(in srgb, ${accent} 16%, transparent)`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Icon size={18} color={accent} strokeWidth={1.8} aria-hidden />
            </span>
            <span style={{ flex: 1, minWidth: 0, display: 'block' }}>
              <span style={{ display: 'block', fontFamily: font, fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)' }}>{g.name}</span>
              <span style={{ display: 'block', fontFamily: font, fontSize: 13, color: 'var(--aurora-lo)', marginTop: 1 }}>{sub}</span>
              <span aria-hidden style={{ display: 'flex', gap: 2, height: 6, borderRadius: 9, overflow: 'hidden', background: 'var(--aurora-gline)', margin: '7px 0 5px' }}>
                {parts.filter(p => p.amount > 0).map(p => <span key={p.userId} style={{ width: `${p.amount / scale * 100}%`, background: colorOf(p.userId) }} />)}
                {other > 0 && <span style={{ width: `${other / scale * 100}%`, background: 'color-mix(in srgb, var(--aurora-hi) 30%, transparent)' }} />}
              </span>
              <span style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontFamily: font, fontSize: 13, color: 'var(--aurora-lo)' }}>
                {parts.map(p => <span key={p.userId} style={{ whiteSpace: 'nowrap' }}><b style={{ color: colorOf(p.userId) }}>{p.name}</b> {formatAmount(p.amount)}</span>)}
              </span>
            </span>
            <span style={{ display: 'flex', flexShrink: 0 }}>
              {people.map((p, k) => <span key={p.userId} style={{ marginLeft: k ? -6 : 0, borderRadius: '50%', boxShadow: '0 0 0 2px var(--aurora-panel)' }}><MemberAvatar userId={p.userId} userName={p.name} avatarUrl={p.avatarUrl} size={24} /></span>)}
            </span>
          </button>
        )
      })}
    </GlassCard>
  )
}
