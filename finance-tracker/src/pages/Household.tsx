import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { Copy, Check, ChevronDown, Crown, Users } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { SharedGoalsCard } from '../components/SharedGoal'
import { useSavings } from '../hooks/useSavings'
import { MemberAvatar } from '../components/MemberAvatar'
import { BottomSheet } from '../components/BottomSheet'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { GlassCard } from '../components/GlassCard'
import { HeroCard, HeroFigure, HeroLedger } from '../components/HeroCard'
import { SharedCategoriesCard } from '../components/SharedCategoriesCard'
import type { SharedCategoryTile } from '../components/SharedCategoriesCard'
import { useAuth } from '../context/AuthContext'
import { useFormatters } from '../hooks/useFormatters'
import { useCategories } from '../hooks/useCategories'
import { useCountUp } from '../hooks/useCountUp'
import { useTranslation } from '../i18n'
import { signFor, todayISO } from '../utils/format'
import { ListSkeleton } from '../components/QueryState'
import { showErrorToast } from '../lib/toastStore'
import { apiErrorMessage } from '../utils/apiError'
import { pluralText, type PluralForms } from '../utils/plural'
import { getMyHousehold, getMonthlyStats, getActivity, leaveHousehold, regenerateInviteCode, removeHouseholdMember } from '../api/households'
import { getSummaryCards } from '../api/transactions'
import { shareCategories } from '../api/categories'
import type { HouseholdData, MonthlyStats, ActivityItem } from '../api/households'
import { parseDescription } from '../hooks/useFixedExpenses'
import { DenseCard, DenseRow } from '../components/DenseList'
import { limitIsFixedOnly } from '../utils/budgetLevel'
import { chipColors } from '../utils/chip'

const CAT_COLORS = ['#10B981', '#3B82F6', '#F59E0B', '#EC4899', '#A78BFA', '#F97316']

function timeAgo(iso: string, ht: { timeJustNow: string; timeMinutes: string; timeHours: string; timeYesterday: string; timeDays: PluralForms }, locale: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60000)
  const hours = Math.floor(mins / 60)
  const days = Math.floor(hours / 24)
  if (mins < 2) return ht.timeJustNow
  if (mins < 60) return ht.timeMinutes.replace('{n}', String(mins))
  if (hours < 24) return ht.timeHours.replace('{n}', String(hours))
  if (days === 1) return ht.timeYesterday
  return pluralText(days, ht.timeDays, locale)
}

/** Rows per request of the activity feed; the next page loads on scroll. */
const ACTIVITY_PAGE = 50

interface HouseholdPageProps {
  month: number
  year: number
  showToast?: (msg: string) => void
}

export function HouseholdPage({ month, year, showToast }: HouseholdPageProps) {
  const { user, refreshUser } = useAuth()
  const { formatAmount, formatAmountParts, formatPercent, formatLongDate } = useFormatters()
  const { categories, reload: reloadCategories } = useCategories()
  const { t, locale } = useTranslation()
  const { household: ht } = t

  const [householdData, setHouseholdData] = useState<HouseholdData | null>(null)
  const [stats, setStats] = useState<MonthlyStats | null>(null)
  const [summaryCards, setSummaryCards] = useState<{ balance: number; income: number; expenses: number; savingsRate: number } | null>(null)
  const [activityFeed, setActivityFeed] = useState<ActivityItem[]>([])
  const [activityMore, setActivityMore] = useState(false)
  const [activityBusy, setActivityBusy] = useState(false)
  // V4: the member the feed is narrowed to ('all' = everyone); the totals stay whole
  const [activityMember, setActivityMember] = useState<string>('all')
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState(false)
  const [shareConfirmId, setShareConfirmId] = useState<string | null>(null)
  const toggleShare = async (id: string, shared: boolean) => {
    try {
      await shareCategories([id], shared)
      const name = categories.find(c => c.id === id)?.name ?? ''
      showToast?.((shared ? ht.sharedOnToast : ht.sharedOffToast).replace('{name}', name))
    } catch { /* the list below reflects the real state */ }
    await reloadCategories()
  }
  const [leavePending, setLeavePending] = useState(false)
  // Members whose "Rozdelenie výdavkov" shows every category, not only the top three
  const [breakdownOpen, setBreakdownOpen] = useState<Set<string>>(new Set())
  const toggleBreakdown = (id: string) => setBreakdownOpen(prev => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id); else next.add(id)
    return next
  })
  // Leaving / removing a member are rare and destructive: only shown in "Spravovať"
  const [manage, setManage] = useState(false)
  const [leaveLoading, setLeaveLoading] = useState(false)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [removePendingId, setRemovePendingId] = useState<string | null>(null)
  const [regeneratePending, setRegeneratePending] = useState(false)

  const householdEnabled = user?.household_enabled ?? false
  const householdId = user?.household_id ?? null

  const handleLeaveHousehold = async () => {
    setLeaveLoading(true)
    try {
      await leaveHousehold()
      localStorage.removeItem('finvu_dashboard_view')
      await refreshUser()
      setLeavePending(false)
    } catch (err: unknown) {
      showErrorToast(apiErrorMessage(err, ht.leaveError, t))
    } finally {
      setLeaveLoading(false)
    }
  }

  // Owner-only management: removing a member and retiring the invite code
  const isOwner = householdData?.members.find(m => m.id === user?.id)?.is_owner ?? false

  const handleRemoveMember = async (memberId: string) => {
    if (!householdId) return
    try {
      await removeHouseholdMember(householdId, memberId)
      setRemovePendingId(null)
      await load()
    } catch (err: unknown) {
      showErrorToast(apiErrorMessage(err, ht.removeMemberError, t))
    }
  }

  const handleRegenerateCode = async () => {
    if (!householdId) return
    try {
      const { invite_code } = await regenerateInviteCode(householdId)
      setHouseholdData(prev => prev ? { ...prev, invite_code } : prev)
      setRegeneratePending(false)
    } catch (err: unknown) {
      showErrorToast(apiErrorMessage(err, ht.regenerateCodeError, t))
    }
  }

  const load = useCallback(async () => {
    if (!householdEnabled || !householdId) { setLoading(false); return }
    setLoading(true)
    try {
      const [hd, ms, activity, sc] = await Promise.all([
        getMyHousehold(),
        getMonthlyStats(householdId, month, year),
        getActivity(householdId, month, year, ACTIVITY_PAGE, 0),
        // Same cumulative balance source as the Dashboard "Rodinné" Hero — the
        // balance carries across months instead of resetting each month.
        getSummaryCards(year, month, 'family').catch(() => null),
      ])
      setHouseholdData(hd)
      setStats(ms)
      setActivityFeed(activity)
      setActivityMore(activity.length === ACTIVITY_PAGE)
      setSummaryCards(sc)
    } catch { /* not authenticated or no household */ }
    setLoading(false)
  }, [householdEnabled, householdId, month, year])

  useEffect(() => { load() }, [load])

  const handleCopy = () => {
    if (!householdData?.invite_code) return
    navigator.clipboard.writeText(householdData.invite_code).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  // O10: the whole month by payment date, 50 rows at a time; the next page
  // loads when the end of the list scrolls into view (no "Zobraziť viac")
  const loadMoreActivity = useCallback(async () => {
    if (!householdId || activityBusy || !activityMore) return
    setActivityBusy(true)
    try {
      const next = await getActivity(householdId, month, year, ACTIVITY_PAGE, activityFeed.length)
      setActivityFeed(prev => [...prev, ...next.filter(n => !prev.some(p => p.id === n.id))])
      setActivityMore(next.length === ACTIVITY_PAGE)
    } catch { setActivityMore(false) }
    setActivityBusy(false)
  }, [householdId, activityBusy, activityMore, month, year, activityFeed.length])
  const activityEnd = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = activityEnd.current
    if (!el || !activityMore) return
    const io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) void loadMoreActivity() }, { rootMargin: '400px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [activityMore, loadMoreActivity])

  const todayKey = todayISO()
  const shownActivity = activityMember === 'all' ? activityFeed : activityFeed.filter(a => a.created_by === activityMember)
  const activityGroups = useMemo(() => {
    const groups: { date: string; items: ActivityItem[] }[] = []
    for (const a of shownActivity) {
      const last = groups[groups.length - 1]
      if (last && last.date === a.date) last.items.push(a)
      else groups.push({ date: a.date, items: [a] })
    }
    return groups
  }, [shownActivity])
  const dayTitle = (date: string) => {
    const d = formatLongDate(date, { day: 'numeric', month: 'long' })
    return date === todayKey ? `${ht.today} · ${d}` : d
  }

  // Hero totals come from the same summary-cards call as the Dashboard family
  // view, so both pages always show identical numbers; the per-member stats
  // (same backend rules) are only the fallback and feed the member cards.
  const totalIncome = summaryCards?.income ?? stats?.total_income ?? 0
  const totalExpenses = summaryCards?.expenses ?? stats?.total_expenses ?? 0
  // Miera úspory ostáva mesačná (príjmy − výdavky za daný mesiac), nezávisle od
  // kumulatívneho zostatku.
  const savingsRate = totalIncome > 0 ? Math.round(((totalIncome - totalExpenses) / totalIncome) * 100) : 0
  const memberCount = householdData?.members.length ?? 0
  const animatedResult = useCountUp(totalIncome - totalExpenses, 800)

  // Every own expense category with the family's spend (paired by name, like the
  // household stats) split per member; shared ones first, most used first
  const categoryTiles = useMemo<SharedCategoryTile[]>(() => {
    const key = (n: string) => n.trim().toLowerCase()
    const tiles = categories
      .filter(c => c.type === 'expense' && c.id)
      .map(c => {
        const withIds = (stats?.per_member ?? [])
          .map(m => ({
            id: m.user_id,
            name: m.name,
            amount: m.category_breakdown.filter(b => key(b.name ?? '') === key(c.name)).reduce((sum, b) => sum + b.amount, 0),
          }))
          .filter(pm => pm.amount > 0)
        const perMember = withIds.map(({ name, amount }) => ({ name, amount }))
        // Member colours as on Kategórie: the user blue, the others from the palette
        const others = (stats?.per_member ?? []).filter(m => m.user_id !== user?.id).map(m => m.user_id)
        const palette = ['#C084FC', '#34D399', '#FBBF24', '#F472B6']
        const split = withIds.map(m => ({ ...m, me: m.id === user?.id, color: m.id === user?.id ? '#60A5FA' : palette[Math.max(0, others.indexOf(m.id)) % palette.length] }))
        return {
          id: c.id!, name: c.name, icon: c.icon, color: c.color, shared: !!c.shared,
          limit: c.budgetLimit ?? 0, spent: perMember.reduce((sum, pm) => sum + pm.amount, 0), perMember,
          limitFixedOnly: limitIsFixedOnly(c), category: c, split,
        }
      })
    const used = (x: SharedCategoryTile) => (x.limit > 0 ? x.spent / x.limit : 0)
    return tiles.sort((x, y) => Number(y.shared) - Number(x.shared) || (x.shared ? used(y) - used(x) : x.name.localeCompare(y.name)))
  }, [stats, categories, user?.id])

  // "Podiel členov": each member's part of the shared categories' spend next
  // to their part of the income (the same per-member stats as the tiles)
  const monthResult = totalIncome - totalExpenses
  // Member colours: the user blue, the others from the palette in household order
  const memberColorOf = useCallback((id: string) => {
    const palette = ['#C084FC', '#34D399', '#FBBF24', '#F472B6']
    const others = (householdData?.members ?? []).filter(m => m.id !== user?.id)
    return id === user?.id ? '#60A5FA' : palette[Math.max(0, others.findIndex(o => o.id === id)) % palette.length]
  }, [householdData, user?.id])
  const { goals: savingsGoals } = useSavings()
  const whoPays = useMemo(() => {
    const members = householdData?.members ?? []
    if (members.length < 2) return null
    const colorOf = memberColorOf
    const rows = members.map(m => {
      const st = stats?.per_member.find(p => p.user_id === m.id)
      const shared = categoryTiles.filter(x => x.shared).reduce((sum, x) => sum + (x.perMember.find(pm => pm.name === st?.name)?.amount ?? 0), 0)
      return { id: m.id, name: m.name, color: colorOf(m.id), shared, income: st?.income ?? 0 }
    })
    const sharedTotal = rows.reduce((s, r) => s + r.shared, 0)
    const incomeTotal = rows.reduce((s, r) => s + r.income, 0)
    if (sharedTotal <= 0) return null
    const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0)
    const withPct = rows.map(r => ({ ...r, sharedPct: pct(r.shared, sharedTotal), incomePct: pct(r.income, incomeTotal) }))
    return { rows: withPct, sharedTotal, incomeTotal }
  }, [householdData, stats, categoryTiles, memberColorOf])

  if (!householdEnabled) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: '64px 20px', textAlign: 'center' }}>
        <div style={{ width: 64, height: 64, borderRadius: 16, background: 'var(--aurora-glass)', border: '1px solid transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Users size={28} color="var(--aurora-faint)" />
        </div>
        <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 14, color: 'var(--aurora-faint)', maxWidth: 280 }}>{ht.notEnabled}</p>
        <button
          onClick={() => { window.location.hash = 'settings' }}
          style={{ fontFamily: "'Outfit', sans-serif", fontSize: 13, fontWeight: 600, color: 'var(--aurora-violet-text)', background: 'color-mix(in srgb, var(--aurora-violet) 10%, transparent)', border: '1px solid color-mix(in srgb, var(--aurora-violet) 20%, transparent)', padding: '8px 20px', borderRadius: 12, cursor: 'pointer' }}
        >
          {ht.enableInSettings}
        </button>
      </div>
    )
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '80px 20px' }}>
        <div style={{ width: 28, height: 28, borderRadius: '50%', border: '2px solid var(--aurora-gline)', borderTopColor: 'var(--aurora-violet)', animation: 'spin 0.8s linear infinite' }} />
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, paddingBottom: 'var(--page-pad-bottom-nofab)' }}>

      {/* ── Hero card ── */}
      <HeroCard variant="neutral">
        {/* Avatar stack top-right */}
        <div style={{ position: 'absolute', top: 0, right: 0, display: 'flex' }}>
          {(householdData?.members ?? []).slice(0, 4).map((m, i) => (
            <div key={m.id} style={{ marginLeft: i > 0 ? -10 : 0, zIndex: 10 - i, borderRadius: '50%', border: '2px solid var(--aurora-bg)' }}>
              <MemberAvatar userId={m.id} userName={m.name} size={34} avatarUrl={m.avatar_url} />
            </div>
          ))}
          {memberCount > 4 && (
            <div style={{ marginLeft: -10, width: 34, height: 34, borderRadius: '50%', background: 'color-mix(in srgb, var(--aurora-violet) 25%, transparent)', border: '2px solid var(--aurora-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Outfit', sans-serif", fontSize: 12, fontWeight: 700, color: 'white', zIndex: 5 }}>
              +{memberCount - 4}
            </div>
          )}
        </div>

        <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-hi)', fontWeight: 600, marginBottom: 8 }}>
          Rodina {householdData?.name ?? ''} · {t.dashboard.heroMonthChange.replace('{month}', t.dashboard.monthsIn[month - 1])}
        </div>
        <div className="hero-split dt-only" style={{ marginTop: 26 }}>
        <div>
        <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap' as const, gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'baseline' }}>
            <span style={{
              fontFamily: "'Outfit', sans-serif", fontWeight: 800, fontSize: 'clamp(34px, 9vw, 44px)', lineHeight: 1,
              background: `linear-gradient(120deg, var(--aurora-hi), ${monthResult < 0 ? 'var(--aurora-rose)' : 'var(--aurora-cyan)'})`,
              WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent',
            }}>
              {monthResult >= 0 ? '+' : '−'}{formatAmountParts(Math.abs(animatedResult)).main}
            </span>
            <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 22, fontWeight: 700, color: 'var(--aurora-hi)' }}>
              {formatAmountParts(Math.abs(animatedResult)).rest}
            </span>
          </div>
          <span style={{
            marginLeft: 'auto', fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 700, padding: '3px 9px', borderRadius: 99,
            background: savingsRate >= 0 ? 'rgba(52,211,153,0.15)' : 'rgba(251,113,133,0.15)',
            color: savingsRate >= 0 ? 'var(--aurora-emerald)' : 'var(--aurora-rose)',
            border: `1px solid ${savingsRate >= 0 ? 'rgba(52,211,153,0.3)' : 'rgba(251,113,133,0.3)'}`,
          }}>
            {savingsRate >= 0 ? `+${savingsRate}% ${ht.savings}` : ht.inMinus}
          </span>
        </div>
        {/* "Od začiatku sledovania" (the running balance) is gone: it is Prehľad's
            Celkový zostatok under another name (owner, 2026-12-09) */}
        </div>
        <div className="hero-stats" style={{ display: 'flex', gap: 8, marginTop: 16 }}>
          <div style={{ background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 16, padding: '10px 12px', flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-hi)', fontWeight: 600, marginBottom: 4 }}>{ht.totalIncomeStat}</div>
            {/* No +/− here (the label and colour say it, as on Prehľad): the sign pushed "€" to a third line */}
            <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 13, fontWeight: 700, color: 'var(--aurora-emerald)', whiteSpace: 'nowrap' }}>{formatAmount(totalIncome)}</div>
          </div>
          <div style={{ background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 16, padding: '10px 12px', flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-hi)', fontWeight: 600, marginBottom: 4 }}>{ht.totalExpensesStat}</div>
            <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 13, fontWeight: 700, color: 'var(--aurora-expense)', whiteSpace: 'nowrap' }}>{formatAmount(totalExpenses)}</div>
          </div>
          <div style={{ background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 16, padding: '10px 12px', flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-hi)', fontWeight: 600, marginBottom: 4 }}>{ht.membersSection}</div>
            <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 700, color: 'var(--aurora-hi)' }}>{memberCount}</div>
          </div>
        </div>
        </div>
        {/* Phone (HM): the bar is what of the income is left (green) and spent (rose) */}
        <HeroLedger
          figure={<HeroFigure main={`${monthResult >= 0 ? '+' : '−'}${formatAmountParts(Math.abs(animatedResult)).main}`} rest={formatAmountParts(Math.abs(animatedResult)).rest} />}
          sub={totalIncome > 0 ? <>{t.dashboard.savingsRate} <b style={{ color: savingsRate >= 0 ? 'var(--aurora-emerald)' : 'var(--aurora-rose)' }}>{formatPercent(savingsRate)}</b></> : undefined}
          segments={[
            { value: Math.max(totalIncome - totalExpenses, 0), color: 'var(--aurora-emerald)' },
            { value: totalExpenses, color: 'var(--aurora-rose)' },
          ]}
          cells={[
            { key: 'in', label: ht.totalIncomeStat, value: formatAmount(totalIncome), dot: 'var(--aurora-emerald)', color: 'var(--aurora-emerald)' },
            { key: 'out', label: ht.totalExpensesStat, value: formatAmount(totalExpenses), dot: 'var(--aurora-rose)' },
            { key: 'members', label: ht.membersSection, value: memberCount },
          ]}
        />
      </HeroCard>

      {/* ── ČLENOVIA section header ── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', flexShrink: 0, margin: 0 }}>{ht.membersSection} ({memberCount})</p>
        {householdData && (
          leavePending ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)' }}>{ht.confirmLeave}</span>
              <button
                onClick={() => setLeavePending(false)}
                style={{ padding: '5px 12px', borderRadius: 10, border: '1px solid var(--aurora-gline)', background: 'transparent', color: 'var(--aurora-lo)', fontSize: 12, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}
              >{t.common.cancel}</button>
              <button
                onClick={handleLeaveHousehold}
                disabled={leaveLoading}
                style={{ padding: '5px 12px', borderRadius: 10, border: '1px solid rgba(251,113,133,0.3)', background: 'rgba(251,113,133,0.1)', color: 'var(--aurora-rose)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: "'Manrope', sans-serif", opacity: leaveLoading ? 0.6 : 1 }}
              >{leaveLoading ? '...' : ht.confirmBtn}</button>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
              {householdData.invite_code && (
                <button
                  onClick={() => setInviteOpen(true)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,var(--aurora-violet),var(--aurora-fuchsia))', color: 'white', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: "'Outfit', sans-serif", whiteSpace: 'nowrap' }}
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                  {ht.inviteMember}
                </button>
              )}
              {manage && (
                <button
                  type="button"
                  onClick={() => setLeavePending(true)}
                  style={{ padding: '5px 11px', borderRadius: 10, border: '1px solid var(--aurora-rose)', background: 'transparent', color: 'var(--aurora-rose)', fontSize: 12, fontWeight: 500, whiteSpace: 'nowrap', cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}
                >{ht.leaveHousehold}</button>
              )}
              <button
                type="button"
                aria-pressed={manage}
                onClick={() => setManage(v => !v)}
                style={{ padding: '5px 11px', borderRadius: 10, border: '1px solid var(--aurora-gline)', background: manage ? 'var(--aurora-hover)' : 'transparent', color: 'var(--aurora-lo)', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}
              >{manage ? ht.manageDone : ht.manage}</button>
            </div>
          )
        )}
      </div>

      {/* ── Member cards grid ── */}
      {householdData && (
        <div className="grid grid-cols-1 lg:grid-cols-3" style={{ gap: 14 }}>
          {householdData.members.map((m, mi) => {
            const memberStats = stats?.per_member.find(p => p.user_id === m.id)
            const inc = memberStats?.income ?? 0
            const exp = memberStats?.expenses ?? 0
            const bal = inc - exp
            const memberColor = CAT_COLORS[mi % CAT_COLORS.length]
            const catBreakdown = (memberStats?.category_breakdown ?? [])
              .filter(c => c.amount > 0)
              .sort((a, b) => b.amount - a.amount)
              .map((c, ci) => ({ name: c.name, val: c.amount, color: c.color ?? CAT_COLORS[ci % CAT_COLORS.length] }))
            return (
              <GlassCard key={m.id} radius={20}>
                {/* Avatar + name + role */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                  <div style={{ position: 'relative', flexShrink: 0 }}>
                    <MemberAvatar userId={m.id} userName={m.name} size={52} avatarUrl={m.avatar_url} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 15, fontWeight: 600, color: 'var(--aurora-hi)', marginBottom: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</p>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      {m.is_owner ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, padding: '2px 7px', borderRadius: 99, background: 'color-mix(in srgb, var(--aurora-violet) 13%, transparent)', color: 'var(--aurora-violet-text)', border: '1px solid color-mix(in srgb, var(--aurora-violet) 20%, transparent)' }}>
                          <Crown size={9} /> {ht.owner}
                        </span>
                      ) : (
                        <span style={{ fontSize: 12, fontWeight: 500, padding: '2px 7px', borderRadius: 99, background: 'var(--aurora-glass)', color: 'var(--aurora-faint)', border: '1px solid transparent' }}>
                          {ht.member}
                        </span>
                      )}
                      <span style={{ width: 4, height: 4, borderRadius: '50%', background: memberColor, display: 'inline-block' }} />
                    </div>
                  </div>
                  {manage && isOwner && m.id !== user?.id && (
                    removePendingId === m.id ? (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
                        <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)' }}>{ht.confirmRemoveMember}</span>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button onClick={() => handleRemoveMember(m.id)} style={{ fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 8, border: '1px solid rgba(251,113,133,0.4)', background: 'rgba(251,113,133,0.12)', color: 'var(--aurora-rose)', cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}>{ht.confirmBtn}</button>
                          <button type="button" className="hit-44" aria-label={t.common.cancel} title={t.common.cancel} onClick={() => setRemovePendingId(null)} style={{ fontSize: 12, padding: '4px 10px', borderRadius: 8, border: '1px solid var(--aurora-gline)', background: 'transparent', color: 'var(--aurora-lo)', cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}>✕</button>
                        </div>
                      </div>
                    ) : (
                      <button
                        onClick={() => setRemovePendingId(m.id)}
                        title={ht.removeMember}
                        aria-label={ht.removeMember}
                        style={{ flexShrink: 0, fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 8, border: '1px solid var(--aurora-gline)', background: 'transparent', color: 'var(--aurora-faint)', cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}
                      >{ht.removeMember}</button>
                    )
                  )}
                </div>

                {/* 3-col mini stats */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 14 }}>
                  <div style={{ textAlign: 'center', padding: '8px 6px', background: 'rgba(52,211,153,0.08)', borderRadius: 10 }}>
                    <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 600, color: 'var(--aurora-faint)', marginBottom: 2 }}>{ht.incomeStat}</p>
                    <p style={{ fontFamily: "'Outfit', sans-serif", fontWeight: 700, fontSize: 13, color: 'var(--aurora-emerald)' }}>{signFor(inc, '+')}{formatAmount(inc)}</p>
                  </div>
                  <div style={{ textAlign: 'center', padding: '8px 6px', background: 'rgba(251,113,133,0.08)', borderRadius: 10 }}>
                    <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 600, color: 'var(--aurora-faint)', marginBottom: 2 }}>{ht.expensesStat}</p>
                    <p style={{ fontFamily: "'Outfit', sans-serif", fontWeight: 700, fontSize: 13, color: 'var(--aurora-expense)' }}>{signFor(exp, '−')}{formatAmount(exp)}</p>
                  </div>
                  <div style={{ textAlign: 'center', padding: '8px 6px', background: 'color-mix(in srgb, var(--aurora-violet) 8%, transparent)', borderRadius: 10 }}>
                    <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 600, color: 'var(--aurora-faint)', marginBottom: 2 }}>{ht.balanceStat}</p>
                    <p style={{ fontFamily: "'Outfit', sans-serif", fontWeight: 700, fontSize: 13, color: bal >= 0 ? 'var(--aurora-violet-text)' : 'var(--aurora-rose)' }}>
                      {bal >= 0 ? '+' : '−'}{formatAmount(Math.abs(bal))}
                    </p>
                  </div>
                </div>

                {/* Rozdelenie výdavkov: the three largest categories as rows (a 12-colour
                    strip with a dotted paragraph under it could not be read) */}
                {exp > 0 && (() => {
                  const catTotal = catBreakdown.reduce((sum, x) => sum + x.val, 0)
                  const open = breakdownOpen.has(m.id)
                  return (
                    <>
                      <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 600, color: 'var(--aurora-faint)', marginBottom: 8 }}>{ht.expenseBreakdown}</p>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                        {(open ? catBreakdown : catBreakdown.slice(0, 3)).map(c => (
                          <div key={c.name}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-lo)', marginBottom: 3 }}>
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                              <span style={{ fontFamily: "'Outfit', sans-serif", color: 'var(--aurora-hi)', whiteSpace: 'nowrap' }}>{formatAmount(c.val)} <span style={{ color: 'var(--aurora-faint)' }}>{formatPercent(catTotal > 0 ? (c.val / catTotal) * 100 : 0)}</span></span>
                            </div>
                            <div style={{ height: 4, borderRadius: 99, background: 'var(--aurora-gline)', overflow: 'hidden' }}>
                              <div style={{ height: '100%', width: `${catTotal > 0 ? (c.val / catTotal) * 100 : 0}%`, background: c.color, borderRadius: 99 }} />
                            </div>
                          </div>
                        ))}
                        {catBreakdown.length > 3 && (
                          // Opens the rest of the categories in place
                          <button
                            type="button"
                            onClick={() => toggleBreakdown(m.id)}
                            aria-expanded={open}
                            style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: 32, padding: '0 2px', background: 'transparent', border: 'none', cursor: 'pointer', fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 600, color: 'var(--aurora-violet-text)' }}
                          >
                            {open
                              ? ht.showLess
                              : `${ht.andMore.replace('{n}', String(catBreakdown.length - 3))} · ${formatAmount(catBreakdown.slice(3).reduce((sum, x) => sum + x.val, 0))}`}
                            {!open && <ChevronDown size={14} aria-hidden />}
                          </button>
                        )}
                      </div>
                    </>
                  )
                })()}
              </GlassCard>
            )
          })}
          {whoPays && (
            // Own height in the grid row (stretched to the member cards it was half empty)
            <GlassCard radius={20} style={{ alignSelf: 'start' }}>
              <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', margin: '0 0 12px' }}>{ht.whoPaysTitle}</p>
              {([['shared', ht.sharedSpend, whoPays.sharedTotal], ['income', ht.incomeShare, whoPays.incomeTotal]] as const).map(([kind, label, total]) => (
                <div key={kind} style={{ marginBottom: kind === 'shared' ? 14 : 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', marginBottom: 6 }}>
                    <span>{label}</span><span style={{ fontFamily: "'Outfit', sans-serif", color: 'var(--aurora-lo)' }}>{formatAmount(total)}</span>
                  </div>
                  <div style={{ display: 'flex', height: 10, borderRadius: 6, overflow: 'hidden', background: 'var(--aurora-gline)', opacity: kind === 'income' ? 0.75 : 1 }}>
                    {whoPays.rows.map(r => <div key={r.id} style={{ width: `${kind === 'shared' ? r.sharedPct : r.incomePct}%`, background: r.color }} />)}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginTop: 6, fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)' }}>
                    {whoPays.rows.map(r => (
                      <span key={r.id} style={{ whiteSpace: 'nowrap' }}>
                        <b style={{ color: r.color }}>{r.name}</b> {formatAmount(kind === 'shared' ? r.shared : r.income)} · {formatPercent(kind === 'shared' ? r.sharedPct : r.incomePct)}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </GlassCard>
          )}
        </div>
      )}

      {/* ── Shared categories: family spend vs. the common limit, tiles to mark/unmark them ── */}
      {householdData && householdData.members.length > 1 && (
        <SharedCategoriesCard
          tiles={categoryTiles}
          onShare={id => setShareConfirmId(id)}
          onUnshare={id => void toggleShare(id, false)}
        />
      )}

      {/* ── N5: shared savings goals, only when one exists ── */}
      <SharedGoalsCard goals={savingsGoals} colorOf={memberColorOf} />

      {/* ── Activity: one timeline by payment date (U9) + member filter (V4);
          desktop keeps the month's totals per member beside it ── */}
      {activityFeed.length > 0 && (
        <div className="household-activity">
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', margin: 0 }}>{ht.activityLabel}</p>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 700, padding: '3px 9px', borderRadius: 99, background: 'rgba(52,211,153,0.13)', color: 'var(--aurora-emerald)' }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--aurora-emerald)', animation: 'pulse-glow 1.5s ease-in-out infinite', display: 'inline-block' }} />
                Live
              </span>
            </div>
            {householdData && householdData.members.length > 1 && (
              <div role="group" aria-label={ht.activityFilter} style={{ display: 'flex', gap: 8, overflowX: 'auto', marginBottom: 12 }}>
                {[{ id: 'all', name: t.search.everyone }, ...householdData.members.map(m => ({ id: m.id, name: m.name }))].map(m => {
                  const on = activityMember === m.id
                  return (
                    <button key={m.id} type="button" aria-pressed={on} onClick={() => setActivityMember(m.id)}
                      style={{ flexShrink: 0, padding: '7px 14px', borderRadius: 99, cursor: 'pointer', fontFamily: "'Manrope', sans-serif", fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap',
                        ...chipColors(on) }}>
                      {m.name}
                    </button>
                  )
                })}
              </div>
            )}
            {activityGroups.map(group => {
              const net = group.items.reduce((n, x) => n + (x.type === 'income' ? x.amount : -x.amount), 0)
              return (
                <div key={group.date} style={{ marginBottom: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, padding: '6px 14px 8px' }}>
                    <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 700, color: 'var(--aurora-hi)' }}>{dayTitle(group.date)}</span>
                    <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', whiteSpace: 'nowrap' }}>{net >= 0 ? '+' : '−'}{formatAmount(Math.abs(net))}</span>
                  </div>
                  <DenseCard>
                    {group.items.map(a => {
                      const member = householdData?.members.find(m => m.id === a.created_by)
                      const name = a.created_by_name ?? member?.name ?? '?'
                      const isIncome = a.type === 'income'
                      const description = parseDescription(a.description, 1).label || '—'
                      // The time it was entered only for rows entered today
                      const enteredToday = new Date(a.created_at).toDateString() === new Date().toDateString()
                      const meta = [name, a.category_name?.trim() || (isIncome ? ht.income : t.annual.noCategory), enteredToday ? timeAgo(a.created_at, ht, locale) : ''].filter(Boolean).join(' · ')
                      return (
                        <DenseRow key={a.id}>
                          <MemberAvatar userId={a.created_by ?? 'unknown'} userName={name} size={34} avatarUrl={member?.avatar_url ?? null} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{description}</div>
                            <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{meta}</div>
                          </div>
                          <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 15, fontWeight: 700, color: isIncome ? 'var(--aurora-emerald)' : 'var(--aurora-expense)', flexShrink: 0 }}>
                            {isIncome ? '+' : '−'}{formatAmount(a.amount)}
                          </span>
                        </DenseRow>
                      )
                    })}
                  </DenseCard>
                </div>
              )
            })}
            <div ref={activityEnd} aria-hidden style={{ height: 1 }} />
            {activityBusy && <ListSkeleton />}
          </div>

          {/* Desktop: the month per member, stays in view while the feed scrolls */}
          {stats && stats.per_member.length > 0 && (
            <div className="hidden lg:block" style={{ position: 'sticky', top: 16, alignSelf: 'start' }}>
              <GlassCard radius={16}>
                <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', margin: '0 0 6px' }}>{t.months[month - 1]}</p>
                {stats.per_member.map(m => (
                  <div key={m.user_id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: '1px solid var(--aurora-gline)' }}>
                    <MemberAvatar userId={m.user_id} userName={m.name} size={26} avatarUrl={householdData?.members.find(x => x.id === m.user_id)?.avatar_url ?? null} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</div>
                      <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 11.5, color: 'var(--aurora-faint)' }}>{ht.memberExpenses}</div>
                    </div>
                    <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 700, color: 'var(--aurora-hi)', whiteSpace: 'nowrap' }}>{formatAmount(m.expenses)}</span>
                  </div>
                ))}
              </GlassCard>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={shareConfirmId !== null}
        message={t.expenses.categories.shareConfirm}
        neutral
        onConfirm={() => { const id = shareConfirmId; setShareConfirmId(null); if (id) void toggleShare(id, true) }}
        onCancel={() => setShareConfirmId(null)}
      />

      {/* ── Invite BottomSheet ── */}
      <BottomSheet open={inviteOpen} onClose={() => setInviteOpen(false)} title={ht.inviteMember}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20, alignItems: 'center', padding: '8px 0' }}>
          <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 14, color: 'var(--aurora-faint)', textAlign: 'center', lineHeight: 1.6 }}>
            {ht.inviteCodeDesc}
          </div>
          {householdData?.invite_code && (
            <div style={{ background: 'white', borderRadius: 20, padding: 20, boxShadow: '0 8px 24px -8px color-mix(in srgb, var(--aurora-violet) 35%, transparent)' }}>
              <QRCodeSVG value={householdData.invite_code} size={200} level="M" />
            </div>
          )}
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 700, color: 'var(--aurora-faint)', marginBottom: 6 }}>
              {ht.inviteCode}
            </div>
            <code style={{ fontFamily: "'Outfit', sans-serif", fontWeight: 700, color: 'var(--aurora-violet-text)', letterSpacing: '3px', fontSize: 18 }}>
              {householdData?.invite_code}
            </code>
          </div>
          <button
            onClick={handleCopy}
            style={{ display: 'flex', alignItems: 'center', gap: 8, height: 48, padding: '0 32px', borderRadius: 14, background: copied ? 'rgba(52,211,153,0.15)' : 'linear-gradient(135deg,var(--aurora-violet),var(--aurora-fuchsia))', color: copied ? 'var(--aurora-emerald)' : 'white', fontSize: 15, fontWeight: 600, border: copied ? '1px solid rgba(52,211,153,0.3)' : 'none', cursor: 'pointer', fontFamily: "'Outfit', sans-serif", transition: 'all 0.2s', width: '100%', justifyContent: 'center' }}
          >
            {copied ? <><Check size={16} /> {ht.copied}</> : <><Copy size={16} /> {ht.copyCodeBtn}</>}
          </button>
          {isOwner && (
            regeneratePending ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', alignItems: 'center' }}>
                <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', textAlign: 'center' }}>{ht.confirmRegenerateCode}</span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button onClick={handleRegenerateCode} style={{ fontSize: 13, fontWeight: 600, padding: '8px 18px', borderRadius: 10, border: '1px solid rgba(251,113,133,0.4)', background: 'rgba(251,113,133,0.12)', color: 'var(--aurora-rose)', cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}>{ht.confirmBtn}</button>
                  <button type="button" aria-label={t.common.cancel} title={t.common.cancel} onClick={() => setRegeneratePending(false)} style={{ fontSize: 13, padding: '8px 18px', borderRadius: 10, border: '1px solid var(--aurora-gline)', background: 'transparent', color: 'var(--aurora-lo)', cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}>✕</button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setRegeneratePending(true)}
                style={{ background: 'transparent', border: 'none', color: 'var(--aurora-faint)', textDecoration: 'underline', fontSize: 13, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}
              >{ht.regenerateCode}</button>
            )
          )}
        </div>
      </BottomSheet>
    </div>
  )
}
