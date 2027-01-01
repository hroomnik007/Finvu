import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { Copy, Check, ChevronDown, Crown, Users } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { SharedGoalsCard } from '../components/SharedGoal'
import { useSavings } from '../hooks/useSavings'
import { usePersonColors } from '../hooks/usePersonColors'
import { MemberAvatar } from '../components/MemberAvatar'
import { BottomSheet } from '../components/BottomSheet'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Reveal } from '../components/Reveal'
import { GlassCard } from '../components/GlassCard'
import { CategoryRings } from '../components/CategoryTiles'
import { shareFigure } from '../utils/categoryFigure'
import { HeroCard, HeroFigure, HeroLedger } from '../components/HeroCard'
import { SharedCategoriesCard } from '../components/SharedCategoriesCard'
import type { SharedCategoryTile } from '../components/SharedCategoriesCard'
import { useAuth } from '../context/AuthContext'
import { useFormatters } from '../hooks/useFormatters'
import { useIsDesktop } from '../hooks/useIsDesktop'
import { useCategories } from '../hooks/useCategories'
import { useQueryClient } from '@tanstack/react-query'
import { PageHead } from '../components/PageHead'
import { MonthSwipe } from '../components/MonthSwipe'
import { ACTIVITY_PAGE, fetchHouseholdMonth, householdMonthKey, type HouseholdMonth } from '../hooks/useHousehold'
import { CountUp } from '../components/CountUp'
import { useTranslation } from '../i18n'
import { signFor, todayISO } from '../utils/format'
import { ListSkeleton } from '../components/QueryState'
import { showErrorToast } from '../lib/toastStore'
import { apiErrorMessage } from '../utils/apiError'
import { pluralText, type PluralForms } from '../utils/plural'
import { getActivity, leaveHousehold, regenerateInviteCode, removeHouseholdMember } from '../api/households'
import { shareCategories } from '../api/categories'
import type { HouseholdData, MonthlyStats, ActivityItem } from '../api/households'
import { parseDescription } from '../hooks/useFixedExpenses'
import { DenseRow } from '../components/DenseList'
import { limitIsFixedOnly } from '../utils/budgetLevel'
import { useTransfers } from '../hooks/useTransfers'
import { useStickySide } from '../hooks/useStickySide'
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

/** Days of the feed a phone shows before "Staršie dni" (the page was 8000 px tall). */
const PHONE_DAYS = 3

interface HouseholdPageProps {
  month: number
  year: number
  showToast?: (msg: string) => void
}

export function HouseholdPage({ month, year, showToast }: HouseholdPageProps) {
  const { user, refreshUser } = useAuth()
  const { formatAmount, formatAmountParts, formatAmountWhole, formatPercent, formatLongDate } = useFormatters()
  const { categories, reload: reloadCategories } = useCategories()
  const { t, locale } = useTranslation()
  const { household: ht } = t
  const { transferNote } = useTransfers()

  const qc = useQueryClient()
  // The month loaded ahead, if there is one, is on screen from the first frame
  const [first] = useState(() => user?.household_id ? qc.getQueryData<HouseholdMonth>(householdMonthKey(user.household_id, month, year)) : undefined)
  const [householdData, setHouseholdData] = useState<HouseholdData | null>(first?.household ?? null)
  const [stats, setStats] = useState<MonthlyStats | null>(first?.stats ?? null)
  const [summaryCards, setSummaryCards] = useState<{ balance: number; income: number; expenses: number; savingsRate: number } | null>(first?.cards ?? null)
  const [activityFeed, setActivityFeed] = useState<ActivityItem[]>(first?.activity ?? [])
  const [activityMore, setActivityMore] = useState((first?.activity.length ?? 0) === ACTIVITY_PAGE)
  const [activityBusy, setActivityBusy] = useState(false)
  // V4: the member the feed is narrowed to ('all' = everyone); the totals stay whole
  const [activityMember, setActivityMember] = useState<string>('all')
  const [loading, setLoading] = useState(!first)
  const loadSeq = useRef(0)
  const [copied, setCopied] = useState(false)
  const [shareConfirmId, setShareConfirmId] = useState<string | null>(null)
  const [unshareId, setUnshareId] = useState<string | null>(null)
  // B10: phones start with the seven latest days, the rest on request (per month)
  const [olderOpenFor, setOlderOpenFor] = useState<string | null>(null)
  const isDesktop = useIsDesktop()
  const [isPhone] = useState(() => typeof window !== 'undefined' && !window.matchMedia?.('(min-width: 1024px)').matches)
  const toggleShare = async (id: string, shared: boolean) => {
    try {
      await shareCategories([id], shared)
      const name = categories.find(c => c.id === id)?.name ?? ''
      showToast?.((shared ? ht.sharedOnToast : ht.sharedOffToast).replace('{name}', name))
    } catch { /* the list below reflects the real state */ }
    await reloadCategories()
  }
  const [leavePending, setLeavePending] = useState(false)
  // Members whose "Rozdelenie výdavkov" shows every category, not only the top four
  const [breakdownOpen, setBreakdownOpen] = useState<Set<string>>(new Set())
  // Side by side (desktop) all members open and close together, so no card is just stretched
  const toggleBreakdown = (id: string) => setBreakdownOpen(prev => {
    if (!isPhone) return new Set(prev.has(id) ? [] : householdData?.members.map(m => m.id))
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
    const queryKey = householdMonthKey(householdId, month, year)
    const seq = ++loadSeq.current
    const show = (d: HouseholdMonth) => {
      if (seq !== loadSeq.current) return
      setHouseholdData(d.household)
      setStats(d.stats)
      setActivityFeed(d.activity)
      setActivityMore(d.activity.length === ACTIVITY_PAGE)
      setSummaryCards(d.cards)
      setLoading(false)
    }
    // A month seen or loaded ahead shows at once and refreshes behind
    const cached = qc.getQueryData<HouseholdMonth>(queryKey)
    if (cached) show(cached)
    else setLoading(true)
    try {
      show(await qc.fetchQuery({ queryKey, queryFn: () => fetchHouseholdMonth(householdId, month, year), staleTime: 0 }))
    } catch { /* not authenticated or no household */ }
    if (seq === loadSeq.current) setLoading(false)
  }, [householdEnabled, householdId, month, year, qc])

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
  const monthKey = `${year}-${month}`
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
  const ringsOf = (items: { id: string; name: string; icon?: string | null; val: number; color: string }[], total: number) => items.map(c => ({
    id: c.id, name: c.name, icon: c.icon, color: c.color, parts: shareFigure(c.val, total, c.color),
    short: formatAmountWhole(Math.round(c.val)), text: formatAmount(c.val),
    label: `${formatAmount(c.val)}, ${formatPercent(total > 0 ? (c.val / total) * 100 : 0)}`,
  }))
  const foldOlder = isPhone && olderOpenFor !== monthKey && activityGroups.length > PHONE_DAYS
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

  const { colorOf: personColorOf } = usePersonColors()
  const memberColorOf = useCallback((id: string) => personColorOf(id).from, [personColorOf])

  // Every own expense category with the family's spend (paired by name, like the
  // household stats) split per member; shared ones first, most used first
  const categoryTiles = useMemo<SharedCategoryTile[]>(() => {
    const key = (n: string) => n.trim().toLowerCase()
    const tiles = categories
      .filter(c => c.type === 'expense' && c.id)
      .map(c => {
        const split = (stats?.per_member ?? [])
          .map(m => ({
            id: m.user_id, name: m.name, me: m.user_id === user?.id, color: memberColorOf(m.user_id),
            amount: m.category_breakdown.filter(b => key(b.name ?? '') === key(c.name)).reduce((sum, b) => sum + b.amount, 0),
          }))
          .filter(m => m.amount > 0)
        return {
          id: c.id!, name: c.name, icon: c.icon, color: c.color, shared: !!c.shared,
          limit: c.budgetLimit ?? 0, spent: split.reduce((sum, m) => sum + m.amount, 0),
          limitFixedOnly: limitIsFixedOnly(c), split,
        }
      })
    const used = (x: SharedCategoryTile) => (x.limit > 0 ? x.spent / x.limit : 0)
    return tiles.sort((x, y) => Number(y.shared) - Number(x.shared) || (x.shared ? used(y) - used(x) : x.name.localeCompare(y.name)))
  }, [stats, categories, user?.id, memberColorOf])

  // "Podiel členov": each member's part of the shared categories' spend next
  // to their part of the income (the same per-member stats as the tiles)
  const monthResult = totalIncome - totalExpenses
  const { goals: savingsGoals } = useSavings()
  const whoPays = useMemo(() => {
    const members = householdData?.members ?? []
    if (members.length < 2) return null
    const colorOf = memberColorOf
    const rows = members.map(m => {
      const st = stats?.per_member.find(p => p.user_id === m.id)
      const shared = categoryTiles.filter(x => x.shared).reduce((sum, x) => sum + (x.split.find(p => p.id === m.id)?.amount ?? 0), 0)
      return { id: m.id, name: m.name, color: colorOf(m.id), shared, income: st?.income ?? 0 }
    })
    const sharedTotal = rows.reduce((s, r) => s + r.shared, 0)
    const incomeTotal = rows.reduce((s, r) => s + r.income, 0)
    if (sharedTotal <= 0) return null
    const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0)
    const withPct = rows.map(r => ({ ...r, sharedPct: pct(r.shared, sharedTotal), incomePct: pct(r.income, incomeTotal) }))
    return { rows: withPct, sharedTotal, incomeTotal }
  }, [householdData, stats, categoryTiles, memberColorOf])
  const hasSide = !!whoPays || (householdData?.members.length ?? 0) > 1
  const sideRef = useStickySide<HTMLDivElement>()

  if (!householdEnabled) {
    return (
      <>
      <PageHead gap={0} />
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
      </>
    )
  }

  // Another month keeps the page (dimmed) until its figures arrive
  if (loading && !householdData) {
    return (
      <>
      <PageHead gap={0} />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '80px 20px' }}>
        <div style={{ width: 28, height: 28, borderRadius: '50%', border: '2px solid var(--aurora-gline)', borderTopColor: 'var(--aurora-violet)', animation: 'spin 0.8s linear infinite' }} />
      </div>
      </>
    )
  }

  return (
    <div className={loading ? 'is-waiting' : undefined} style={{ display: 'flex', flexDirection: 'column', gap: 20, paddingBottom: 'var(--page-pad-bottom-nofab)' }}>
      <PageHead gap={20} summary={`${monthResult >= 0 ? '+' : '−'}${formatAmount(Math.abs(monthResult))}`} />

      {/* ── Hero card ── */}
      <MonthSwipe>
      <HeroCard variant="household">
        {/* Avatar stack top-right */}
        <div style={{ position: 'absolute', top: 0, right: 0, display: 'flex' }}>
          {(householdData?.members ?? []).slice(0, 4).map((m, i) => (
            <div key={m.id} style={{ marginLeft: i > 0 ? -10 : 0, zIndex: 10 - i, borderRadius: '50%', border: '2px solid var(--aurora-bg)' }}>
              <MemberAvatar userId={m.id} userName={m.name} size={34} avatarUrl={m.avatar_url} />
            </div>
          ))}
          {memberCount > 4 && (
            <div style={{ marginLeft: -10, width: 34, height: 34, borderRadius: '50%', background: 'color-mix(in srgb, var(--aurora-violet) 25%, transparent)', border: '2px solid var(--aurora-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Outfit', sans-serif", fontSize: 13, fontWeight: 700, color: 'var(--aurora-hi)', zIndex: 5 }}>
              +{memberCount - 4}
            </div>
          )}
        </div>

        <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-hi)', fontWeight: 600, marginBottom: 8, paddingRight: 28 + Math.min(memberCount, 5) * 24 }}>
          {ht.familyName.replace('{name}', householdData?.name ?? '')} · {t.dashboard.heroMonthChange.replace('{month}', t.dashboard.monthsIn[month - 1])}
        </div>
        {/* Hero (HM, phone and desktop): the bar is what of the income is left (green) and spent (rose) */}
        <HeroLedger
          figure={<CountUp value={monthResult}>{v => <HeroFigure main={`${monthResult >= 0 ? '+' : '−'}${formatAmountParts(Math.abs(v)).main}`} rest={formatAmountParts(Math.abs(v)).rest} />}</CountUp>}
          sub={totalIncome > 0 ? <>{t.dashboard.savingsRate} <b style={{ color: savingsRate >= 0 ? 'var(--aurora-emerald)' : 'var(--aurora-rose)' }}>{formatPercent(savingsRate)}</b></> : undefined}
          segments={[
            { value: Math.max(totalIncome - totalExpenses, 0), color: 'var(--aurora-in)' },
            { value: totalExpenses, color: 'var(--aurora-out)' },
          ]}
          cells={[
            { key: 'in', label: ht.totalIncomeStat, value: formatAmount(totalIncome), dot: 'var(--aurora-in)', color: 'var(--aurora-emerald)' },
            { key: 'out', label: ht.totalExpensesStat, value: formatAmount(totalExpenses), dot: 'var(--aurora-out)' },
            { key: 'members', label: ht.membersSection, value: memberCount },
          ]}
        />
      </HeroCard>
      </MonthSwipe>

      {/* ── ČLENOVIA section header ── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 16, fontWeight: 600, color: 'var(--aurora-hi)', flexShrink: 0, margin: 0 }}>{ht.membersSection} ({memberCount})</p>
        {householdData && (
          leavePending ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)' }}>{ht.confirmLeave}</span>
              <button
                onClick={() => setLeavePending(false)}
                style={{ padding: '5px 12px', borderRadius: 10, border: '1px solid var(--aurora-gline)', background: 'transparent', color: 'var(--aurora-lo)', fontSize: 13, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}
              >{t.common.cancel}</button>
              <button
                onClick={handleLeaveHousehold}
                disabled={leaveLoading}
                style={{ padding: '5px 12px', borderRadius: 10, border: '1px solid rgba(251,113,133,0.3)', background: 'rgba(251,113,133,0.1)', color: 'var(--aurora-rose)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: "'Manrope', sans-serif", opacity: leaveLoading ? 0.6 : 1 }}
              >{leaveLoading ? '...' : ht.confirmBtn}</button>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
              {householdData.invite_code && (
                <button
                  onClick={() => setInviteOpen(true)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '9px 16px', borderRadius: 99, border: 'none', background: 'var(--aurora-fill)', color: 'var(--aurora-on-fill)', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: "'Manrope', sans-serif", whiteSpace: 'nowrap' }}
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                  {ht.inviteMember}
                </button>
              )}
              {manage && (
                <button
                  type="button"
                  onClick={() => setLeavePending(true)}
                  style={{ padding: '8px 14px', borderRadius: 99, border: '1px solid var(--aurora-rose)', background: 'transparent', color: 'var(--aurora-rose)', fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap', cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}
                >{ht.leaveHousehold}</button>
              )}
              <button
                type="button"
                aria-pressed={manage}
                onClick={() => setManage(v => !v)}
                style={{ padding: '8px 14px', borderRadius: 99, border: '1px solid var(--aurora-gline)', background: manage ? 'var(--aurora-hover)' : 'transparent', color: 'var(--aurora-lo)', fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}
              >{manage ? ht.manageDone : ht.manage}</button>
            </div>
          )
        )}
      </div>

      {/* ── Desktop (D1): members and activity on the left, the household's figures beside them.
          Phones: one column in the order of the cards' classes ── */}
      <div className={hasSide ? 'hh-layout has-side' : 'hh-layout'}>
      <div className="hh-main">
      {/* ── Member cards grid ── */}
      {householdData && (
        <div className={isDesktop ? 'hh-members' : 'hh-members glass-card is-one'}>
          {householdData.members.map(m => {
            const memberStats = stats?.per_member.find(p => p.user_id === m.id)
            const inc = memberStats?.income ?? 0
            const exp = memberStats?.expenses ?? 0
            const bal = inc - exp
            const memberColor = memberColorOf(m.id)
            const catBreakdown = (memberStats?.category_breakdown ?? [])
              .filter(c => c.amount > 0)
              .sort((a, b) => b.amount - a.amount)
              .map((c, ci) => ({ id: c.category_id ?? c.name, name: c.name, icon: c.icon, val: c.amount, color: c.color ?? CAT_COLORS[ci % CAT_COLORS.length] }))
            const removeControl = manage && isOwner && m.id !== user?.id && (
                    removePendingId === m.id ? (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
                        <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)' }}>{ht.confirmRemoveMember}</span>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button onClick={() => handleRemoveMember(m.id)} style={{ fontSize: 13, fontWeight: 600, padding: '4px 10px', borderRadius: 8, border: '1px solid rgba(251,113,133,0.4)', background: 'rgba(251,113,133,0.12)', color: 'var(--aurora-rose)', cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}>{ht.confirmBtn}</button>
                          <button type="button" className="hit-44" aria-label={t.common.cancel} title={t.common.cancel} onClick={() => setRemovePendingId(null)} style={{ fontSize: 13, padding: '4px 10px', borderRadius: 8, border: '1px solid var(--aurora-gline)', background: 'transparent', color: 'var(--aurora-lo)', cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}>✕</button>
                        </div>
                      </div>
                    ) : (
                      <button
                        onClick={() => setRemovePendingId(m.id)}
                        title={ht.removeMember}
                        aria-label={ht.removeMember}
                        style={{ flexShrink: 0, fontSize: 13, fontWeight: 600, padding: '4px 10px', borderRadius: 8, border: '1px solid var(--aurora-gline)', background: 'transparent', color: 'var(--aurora-faint)', cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}
                      >{ht.removeMember}</button>
                    )
                  )
            // Phone (M8): every member in one card, the breakdown opens on tap
            if (!isDesktop) {
              const open = breakdownOpen.has(m.id)
              const total = catBreakdown.reduce((sum, x) => sum + x.val, 0)
              return (
                <div key={m.id} className="hh-member">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <MemberAvatar userId={m.id} userName={m.name} size={40} avatarUrl={m.avatar_url} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b className="hh-member-name">{m.name}</b>
                      <span>{m.is_owner ? ht.owner : ht.member}</span>
                    </div>
                    {removeControl || (
                      <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <b className="hh-member-sum" style={bal < 0 ? { color: 'var(--aurora-rose)' } : undefined}>{bal >= 0 ? '+' : '−'}{formatAmount(Math.abs(bal))}</b>
                        <span>{ht.balanceStat.toLocaleLowerCase(locale)}</span>
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0 12px', marginTop: 10 }}>
                    <span>{ht.incomeStat} <b>{formatAmount(inc)}</b></span>
                    <span>{ht.expensesStat} <b>{formatAmount(exp)}</b></span>
                  </div>
                  {exp > 0 && (
                    <button type="button" className="fold-btn" aria-expanded={open} onClick={() => toggleBreakdown(m.id)}>
                      <span style={{ flex: 1, fontSize: 14 }}>{ht.expenseBreakdown}</span>
                      <ChevronDown size={16} aria-hidden style={{ transform: open ? 'rotate(180deg)' : 'none' }} />
                    </button>
                  )}
                  {exp > 0 && open && <Reveal><CategoryRings items={ringsOf(catBreakdown, total)} /></Reveal>}
                </div>
              )
            }
            return (
              <GlassCard key={m.id} radius={22}>
                {/* Avatar + name + role */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                  <div style={{ position: 'relative', flexShrink: 0 }}>
                    <MemberAvatar userId={m.id} userName={m.name} size={52} avatarUrl={m.avatar_url} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 15, fontWeight: 600, color: 'var(--aurora-hi)', marginBottom: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</p>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      {m.is_owner ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 13, fontWeight: 600, padding: '2px 7px', borderRadius: 99, background: 'color-mix(in srgb, var(--aurora-violet) 13%, transparent)', color: 'var(--aurora-violet-text)', border: '1px solid color-mix(in srgb, var(--aurora-violet) 20%, transparent)' }}>
                          <Crown size={9} /> {ht.owner}
                        </span>
                      ) : (
                        <span style={{ fontSize: 13, fontWeight: 500, padding: '2px 7px', borderRadius: 99, background: 'var(--aurora-glass)', color: 'var(--aurora-faint)', border: '1px solid transparent' }}>
                          {ht.member}
                        </span>
                      )}
                      <span style={{ width: 4, height: 4, borderRadius: '50%', background: memberColor, display: 'inline-block' }} />
                    </div>
                  </div>
                  {removeControl}
                </div>

                {/* The member's month: plain figures, no boxes (NV) */}
                <div className="balance-cells" style={{ paddingTop: 0, borderTop: 'none', marginBottom: 14 }}>
                  {([
                    [ht.incomeStat, `${signFor(inc, '+')}${formatAmount(inc)}`, 'var(--aurora-emerald)'],
                    [ht.expensesStat, `${signFor(exp, '−')}${formatAmount(exp)}`, 'var(--aurora-hi)'],
                    [ht.balanceStat, `${bal >= 0 ? '+' : '−'}${formatAmount(Math.abs(bal))}`, bal >= 0 ? 'var(--aurora-hi)' : 'var(--aurora-rose)'],
                  ] as const).map(([label, value, color]) => (
                    <div key={label} style={{ minWidth: 0 }}>
                      <span className="hs-l">{label}</span>
                      <span className="hs-v" style={{ color }}>{value}</span>
                    </div>
                  ))}
                </div>

                {/* Rozdelenie výdavkov: the four largest categories as rings, one row (a
                    12-colour strip with a dotted paragraph under it could not be read) */}
                {exp > 0 && (() => {
                  const catTotal = catBreakdown.reduce((sum, x) => sum + x.val, 0)
                  const open = breakdownOpen.has(m.id)
                  return (
                    <>
                      <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, color: 'var(--aurora-faint)', marginBottom: 8 }}>{ht.expenseBreakdown}</p>
                      <Reveal when={open}><CategoryRings items={ringsOf(open || catBreakdown.length <= 4 ? catBreakdown : catBreakdown.slice(0, 4), catTotal)} /></Reveal>
                      {catBreakdown.length > 4 && (
                        // Opens the rest of the categories in place
                        <button
                          type="button"
                          onClick={() => toggleBreakdown(m.id)}
                          aria-expanded={open}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: 32, padding: '0 2px', background: 'transparent', border: 'none', cursor: 'pointer', fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, color: 'var(--aurora-violet-text)' }}
                        >
                          {open
                            ? ht.showLess
                            : `${ht.andMore.replace('{n}', String(catBreakdown.length - 4))} · ${formatAmount(catBreakdown.slice(4).reduce((sum, x) => sum + x.val, 0))}`}
                          {!open && <ChevronDown size={14} aria-hidden />}
                        </button>
                      )}
                    </>
                  )
                })()}
              </GlassCard>
            )
          })}
        </div>
      )}

      {/* ── Activity: one timeline by payment date (U9) + member filter (V4) ── */}
      {activityFeed.length > 0 && (
        <div className="hh-activity">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 16, fontWeight: 600, color: 'var(--aurora-hi)', margin: 0 }}>{ht.activityLabel}</p>
            </div>
            {householdData && householdData.members.length > 1 && (
              <div role="group" aria-label={ht.activityFilter} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                {[{ id: 'all', name: t.search.everyone }, ...householdData.members.map(m => ({ id: m.id, name: m.name }))].map(m => {
                  const on = activityMember === m.id
                  return (
                    <button key={m.id} type="button" aria-pressed={on} onClick={() => setActivityMember(m.id)}
                      style={{ flexShrink: 0, padding: '7px 14px', borderRadius: 99, cursor: 'pointer', fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap',
                        ...chipColors(on) }}>
                      {m.name}
                    </button>
                  )
                })}
              </div>
            )}
            <div className="day-list">
            {(foldOlder ? activityGroups.slice(0, PHONE_DAYS) : activityGroups).map(group => {
              const counted = group.items.filter(x => !x.is_transfer)
              const net = counted.reduce((n, x) => n + (x.type === 'income' ? x.amount : -x.amount), 0)
              return (
                <section key={group.date} className="dense-card is-day day-card">
                  <div className="day-head">
                    <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 700, color: 'var(--aurora-hi)' }}>{dayTitle(group.date)}</span>
                    <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', whiteSpace: 'nowrap' }}>{counted.length > 1 ? `${net >= 0 ? '+' : '−'}${formatAmount(Math.abs(net))}` : ''}</span>
                  </div>
                  <div role="list">
                    {group.items.map(a => {
                      const member = householdData?.members.find(m => m.id === a.created_by)
                      const name = a.created_by_name ?? member?.name ?? '?'
                      const isIncome = a.type === 'income'
                      const description = parseDescription(a.description, 1).label || (a.is_transfer ? ht.transfer : '—')
                      // The time it was entered only for rows entered today
                      const enteredToday = new Date(a.created_at).toDateString() === new Date().toDateString()
                      const meta = [name, a.is_transfer ? transferNote(a.type, a.created_by) : a.category_name?.trim() || (isIncome ? ht.income : t.annual.noCategory), enteredToday ? timeAgo(a.created_at, ht, locale) : ''].filter(Boolean).join(' · ')
                      return (
                        <DenseRow key={a.id}>
                          <MemberAvatar userId={a.created_by ?? 'unknown'} userName={name} size={34} avatarUrl={member?.avatar_url ?? null} />
                          <div className="row-text" style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{description}</div>
                            <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{meta}</div>
                          </div>
                          <span className="row-amount" style={{ fontFamily: "'Outfit', sans-serif", fontSize: 15, fontWeight: 700, color: a.is_transfer ? 'var(--aurora-lo)' : isIncome ? 'var(--aurora-emerald)' : 'var(--aurora-expense)', flexShrink: 0 }}>
                            {a.is_transfer ? '' : isIncome ? '+' : '−'}{formatAmount(a.amount)}
                          </span>
                        </DenseRow>
                      )
                    })}
                  </div>
                </section>
              )
            })}
            </div>
            {foldOlder ? (
              <button
                type="button"
                onClick={() => setOlderOpenFor(monthKey)}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, width: '100%', minHeight: 44, borderRadius: 14, border: '1px solid transparent', background: 'var(--aurora-glass)', color: 'var(--aurora-hi)', cursor: 'pointer', fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600 }}
              >
                {ht.olderDays.replace('{month}', t.dashboard.monthsLower[month - 1])} <ChevronDown size={15} aria-hidden />
              </button>
            ) : (
              <>
                <div ref={activityEnd} aria-hidden style={{ height: 1 }} />
                {activityBusy && <ListSkeleton />}
              </>
            )}
        </div>
      )}
      </div>

      {/* Desktop: the short card first, the shared categories can be many (owner, 2027-01-01) */}
      <div className="hh-side" ref={sideRef}>
        {whoPays && (
          <GlassCard radius={22} className="hh-who">
            <h3 className="card-title" style={{ marginBottom: 12 }}>{ht.whoPaysTitle}</h3>
            {([['shared', ht.sharedSpend, whoPays.sharedTotal], ['income', ht.incomeShare, whoPays.incomeTotal]] as const).map(([kind, label, total]) => (
              <div key={kind} style={{ marginBottom: kind === 'shared' ? 14 : 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', marginBottom: 6 }}>
                  <span>{label}</span><span style={{ fontFamily: "'Outfit', sans-serif", color: 'var(--aurora-lo)' }}>{formatAmount(total)}</span>
                </div>
                <div style={{ display: 'flex', height: 10, borderRadius: 6, overflow: 'hidden', background: 'var(--aurora-gline)', opacity: kind === 'income' ? 0.75 : 1 }}>
                  {whoPays.rows.map(r => <div key={r.id} style={{ width: `${kind === 'shared' ? r.sharedPct : r.incomePct}%`, background: r.color }} />)}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginTop: 6, fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)' }}>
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

      {/* ── Shared categories: family spend vs. the common limit, one row each ── */}
      {householdData && householdData.members.length > 1 && (
        <div className="hh-shared"><SharedCategoriesCard
          tiles={categoryTiles}
          onShare={id => setShareConfirmId(id)}
          onUnshare={id => setUnshareId(id)}
        /></div>
      )}

      {/* ── N5: shared savings goals, only when one exists ── */}
      <div className="hh-goals"><SharedGoalsCard goals={savingsGoals} colorOf={memberColorOf} /></div>
      </div>
      </div>

      <ConfirmDialog
        open={unshareId !== null}
        message={ht.sharedStopTitle.replace('{name}', categories.find(c => c.id === unshareId)?.name ?? '')}
        detail={ht.sharedStopDetail}
        confirmLabel={ht.sharedStop}
        cancelLabel={ht.keep}
        onConfirm={() => { const id = unshareId; setUnshareId(null); if (id) void toggleShare(id, false) }}
        onCancel={() => setUnshareId(null)}
      />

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
            <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 700, color: 'var(--aurora-faint)', marginBottom: 6 }}>
              {ht.inviteCode}
            </div>
            <code style={{ fontFamily: "'Outfit', sans-serif", fontWeight: 700, color: 'var(--aurora-violet-text)', letterSpacing: '3px', fontSize: 18 }}>
              {householdData?.invite_code}
            </code>
          </div>
          <button
            onClick={handleCopy}
            style={{ display: 'flex', alignItems: 'center', gap: 8, height: 48, padding: '0 32px', borderRadius: 14, background: copied ? 'rgba(52,211,153,0.15)' : 'var(--aurora-fill)', color: copied ? 'var(--aurora-emerald)' : 'var(--aurora-on-fill)', fontSize: 15, fontWeight: 600, border: copied ? '1px solid rgba(52,211,153,0.3)' : 'none', cursor: 'pointer', fontFamily: "'Outfit', sans-serif", transition: 'all 0.2s', width: '100%', justifyContent: 'center' }}
          >
            {copied ? <><Check size={16} /> {ht.copied}</> : <><Copy size={16} /> {ht.copyCodeBtn}</>}
          </button>
          {isOwner && (
            regeneratePending ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', alignItems: 'center' }}>
                <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', textAlign: 'center' }}>{ht.confirmRegenerateCode}</span>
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
