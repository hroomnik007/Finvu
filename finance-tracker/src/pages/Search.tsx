import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Repeat, Search, SlidersHorizontal, Tag, ArrowUp } from 'lucide-react'
import { CATEGORY_ICON_MAP } from '../utils/categoryIcons'
import { PageHead } from '../components/PageHead'
import { GlassCard } from '../components/GlassCard'
import { getTransactions } from '../api/transactions'
import { EditTransactionDialog } from '../components/EditTransactionDialog'
import { usePendingDeleteIds } from '../hooks/useUndoableDelete'
import { useOffline } from '../hooks/useOfflineQueue'
import { showToast as notify } from '../lib/toastStore'
import type { Page } from '../App'
import type { ApiTransaction } from '../types'
import { useTags } from '../hooks/useTags'
import { SEARCH_TAG_KEY, SEARCH_TEXT_KEY } from '../utils/searchTag'
import { parseDescription } from '../hooks/useFixedExpenses'
import { useFormatters } from '../hooks/useFormatters'
import { useIsDesktop } from '../hooks/useIsDesktop'
import { useTranslation } from '../i18n'
import { useAuth } from '../context/AuthContext'
import AmountInput from '../components/AmountInput'
import { parseAmountInput } from '../utils/amountInput'
import { DayCard, DenseRow } from '../components/DenseList'
import { DateInput } from '../components/DateInput'
import { groupByDay, signedAmount } from '../utils/groupByDay'
import { dayHeaderParts, toLocalISO } from '../utils/format'
import { pluralCount } from '../utils/plural'
import { MemberAvatar } from '../components/MemberAvatar'
import { useHousehold } from '../hooks/useHousehold'
import { effectiveMemberFilter, memberFilterOptions, type MemberFilter } from '../utils/householdMembers'
import { ownCategory } from '../utils/ownCategory'
import { useCategories } from '../hooks/useCategories'
import { useTransfers } from '../hooks/useTransfers'
import { TransferIcon } from '../components/Transfer'
import { chipColors } from '../utils/chip'

const PAGE = 50

type TypeFilter = 'all' | 'income' | 'expense'

const fieldStyle: React.CSSProperties = {
  background: 'var(--aurora-glass)', border: '1px solid var(--aurora-gline)', borderRadius: 12,
  padding: '9px 12px', color: 'var(--aurora-hi)', fontSize: 13, fontFamily: "'Manrope', sans-serif",
  outline: 'none', boxSizing: 'border-box', width: '100%', minWidth: 0, colorScheme: 'var(--aurora-color-scheme)',
}
const labelStyle: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: 4, fontFamily: "'Manrope', sans-serif",
  fontSize: 13, fontWeight: 700, color: 'var(--aurora-faint)', flex: '1 1 140px', minWidth: 0,
}
const chipStyle = (active: boolean): React.CSSProperties => ({
  padding: '7px 14px', borderRadius: 12, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: "'Manrope', sans-serif",
  // Same active state as the filter pills on Variabilné / Fixné
  ...chipColors(active),
})

// "12,5" or "12.5" → 12.5; empty or invalid → undefined
// The app's date field (DD.MM.YYYY per Settings) with a clear button, instead
// of the browser's own date input whose format follows the browser language
function DateField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useTranslation()
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <DateInput compact value={value} onChange={onChange} />
      {value && <button type="button" onClick={() => onChange('')} aria-label={t.search.reset} title={t.search.reset} style={{ border: 'none', background: 'transparent', color: 'var(--aurora-faint)', cursor: 'pointer', fontSize: 16, lineHeight: 1, padding: 4 }}>×</button>}
    </span>
  )
}

function parseAmount(raw: string): number | undefined {
  const n = parseAmountInput(raw)
  return n != null && n >= 0 ? n : undefined
}

function openPage(page: Page) { window.location.hash = page }

export function SearchPage({ scope }: { scope: 'personal' | 'family' }) {
  const { t, locale } = useTranslation()
  const { user } = useAuth()
  const offline = useOffline()
  const { formatAmount, formatAmountWhole } = useFormatters()
  const isDesktop = useIsDesktop()
  const [text, setText] = useState(() => {
    try { return sessionStorage.getItem(SEARCH_TEXT_KEY) ?? '' } catch { return '' }
  })
  // Phone: amount and date filters fold into one row (they took half the screen)
  const [moreOpen, setMoreOpen] = useState(false)
  const [debounced, setDebounced] = useState(text)
  const [type, setType] = useState<TypeFilter>('all')
  const [minAmount, setMinAmount] = useState('')
  const [maxAmount, setMaxAmount] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [memberSel, setMemberSel] = useState<MemberFilter>('all')
  // Trip / project tag; Kategórie → Štítky → "Zobraziť platby" hands one over
  const { tags } = useTags()
  const [tag, setTag] = useState(() => {
    try { return sessionStorage.getItem(SEARCH_TAG_KEY) ?? '' } catch { return '' }
  })
  // Used once: the next visit to Hľadať starts unfiltered (removed here, not in
  // the initializer, which StrictMode runs twice)
  useEffect(() => { try { sessionStorage.removeItem(SEARCH_TAG_KEY); sessionStorage.removeItem(SEARCH_TEXT_KEY) } catch { /* private mode */ } }, [])
  const [paging, setPaging] = useState({ key: '', limit: PAGE })
  const { members } = useHousehold()
  const { categories } = useCategories()
  const { transferNote } = useTransfers()
  const daySummary = (n: number, sum: string) => (n > 1 ? `${pluralCount(n, t.common.txCount, locale)} · ${sum}` : undefined)

  // Member filter and avatars only make sense when the results mix several
  // sharing members' rows (family scope in a household).
  const memberOptions = scope === 'family' && user?.household_enabled ? memberFilterOptions(members, user.id) : []
  const membersById = new Map(members.map(m => [m.id, m]))
  const member = effectiveMemberFilter(memberSel, memberOptions)

  useEffect(() => {
    const id = setTimeout(() => setDebounced(text.trim()), 300)
    return () => clearTimeout(id)
  }, [text])

  const min = parseAmount(minAmount)
  const max = parseAmount(maxAmount)
  const hasFilter = !!(debounced || type !== 'all' || min !== undefined || max !== undefined || from || to || member !== 'all' || tag)

  // N6 quick filters: a month sets the date range, "Nad 100 €" the minimum; a second tap clears it
  const monthRange = (back: number): [string, string] => {
    const now = new Date()
    return [toLocalISO(new Date(now.getFullYear(), now.getMonth() - back, 1)), toLocalISO(new Date(now.getFullYear(), now.getMonth() - back + 1, 0))]
  }
  const QUICK_MIN = 100
  const quick = [
    { key: 'this', label: t.search.thisMonth, range: monthRange(0) },
    { key: 'last', label: t.search.lastMonth, range: monthRange(1) },
  ].map(q => {
    const on = from === q.range[0] && to === q.range[1]
    return { key: q.key, label: q.label, on, toggle: () => { setFrom(on ? '' : q.range[0]); setTo(on ? '' : q.range[1]) } }
  })
  const overOn = min === QUICK_MIN && max === undefined
  quick.push({ key: 'over', label: t.search.over.replace('{amount}', formatAmountWhole(QUICK_MIN)), on: overOn, toggle: () => { setMinAmount(overOn ? '' : String(QUICK_MIN)); setMaxAmount('') } })

  const [thisMonth, ...moreQuick] = quick
  const activeFilters = [type !== 'all', min !== undefined || max !== undefined, !!(from || to) && !thisMonth.on, member !== 'all', !!tag].filter(Boolean).length

  // A changed search starts again from the first page
  const filterKey = JSON.stringify([debounced, type, min, max, from, to, scope, member, tag])
  const limit = paging.key === filterKey ? paging.limit : PAGE

  const { data, isFetching } = useQuery({
    queryKey: ['search', debounced, type, min ?? null, max ?? null, from, to, scope, member, tag, limit],
    queryFn: () => getTransactions({
      q: debounced || undefined,
      type: type === 'all' ? undefined : type,
      minAmount: min, maxAmount: max,
      from: from || undefined, to: to || undefined,
      limit, scope,
      member: member === 'all' ? undefined : member,
      tag: tag || undefined,
    }),
    // Without a filter the page lists the latest transactions instead of an empty hint
    enabled: !!user,
    placeholderData: prev => prev,
  })

  // Rows waiting in the delete-undo window are hidden, as in the lists
  const pendingDelete = usePendingDeleteIds()
  const results = (data?.data ?? []).filter(r => !pendingDelete.has(r.id))
  const total = data?.total ?? 0

  const qc = useQueryClient()
  const [editing, setEditing] = useState<ApiTransaction | null>(null)
  // One-off rows open right here; a recurring one has its own page with its price history
  const openRow = (r: ApiTransaction) => {
    if (r.isFixed) openPage(r.type === 'income' ? 'income' : 'fixed-expenses')
    else if (offline) notify(t.offline.editOffline)
    else setEditing(r)
  }

  const sums = hasFilter ? data?.sums : undefined
  const parts = sums ? ([['expense', t.search.exp], ['income', t.search.inc]] as const).map(([kind, label]) => ({ kind, label, ...sums[kind] })).filter(p => p.count > 0) : []
  const sumCard = sums && parts.length > 0 && (
    <GlassCard radius={18} className="search-sums">
      {parts.map(p => (
        <div key={p.kind}>
          <div className="quiet-line">{parts.length > 1 || p.kind === 'income' ? p.label : t.common.total}</div>
          <div className="big-sum" style={{ fontSize: parts.length > 1 ? 26 : 34, color: p.kind === 'income' ? 'var(--aurora-emerald)' : undefined }}>{formatAmount(p.total)}</div>
          <div className="quiet-line">{pluralCount(p.count, t.common.txCount, locale)}{p.count > 1 && <> · {t.search.average.replace('{amount}', formatAmount(p.total / p.count))}</>}</div>
        </div>
      ))}
      {sums.recurring > 0 && <p className="quiet-line" style={{ margin: 0, fontSize: 13, flexBasis: '100%' }}>{t.search.noRecurring}</p>}
    </GlassCard>
  )

  function reset() {
    setText(''); setDebounced(''); setType('all'); setMinAmount(''); setMaxAmount(''); setFrom(''); setTo(''); setMemberSel('all'); setTag('')
  }

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '20px calc(20px + var(--page-inset, 0px)) var(--page-pad-bottom-nofab)' }}>
      <PageHead />
      {/* Desktop: filters in a column on the left that stays put, results use the
          rest of the width (a 760 px column left most of a wide screen empty) */}
      <div className="search-layout">
        <div className="search-filters">
        <label className="search-field">
          <Search size={18} strokeWidth={1.8} aria-hidden />
          <input
            type="search"
            // Focus straight away only with a mouse: on a phone it would pop up
            // the keyboard before the user taps the field
            autoFocus={typeof window !== 'undefined' && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches}
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder={t.search.text}
            aria-label={t.search.text}
            maxLength={100}
          />
        </label>
        {/* One row; everything else is behind Filtre, which says how many are on */}
        <div role="group" aria-label={t.search.quick} style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="search-pill" aria-pressed={!from && !to} onClick={() => { setFrom(''); setTo('') }}>{t.search.all}</button>
          <button type="button" className="search-pill" aria-pressed={thisMonth.on} onClick={thisMonth.toggle}>{thisMonth.label}</button>
          <button type="button" className="search-pill" aria-expanded={moreOpen} aria-controls="search-more" onClick={() => setMoreOpen(o => !o)} style={{ marginLeft: 'auto' }}>
            <SlidersHorizontal size={16} aria-hidden /> {t.search.filters}{activeFilters > 0 && <b className="search-count">{activeFilters}</b>}
          </button>
        </div>
        {moreOpen && (
        <GlassCard radius={18} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div id="search-more" style={{ display: 'contents' }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {([['all', t.search.all], ['income', t.search.inc], ['expense', t.search.exp]] as const).map(([v, label]) => (
              <button key={v} type="button" onClick={() => setType(v)} style={chipStyle(type === v)}>{label}</button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {moreQuick.map(q => (
              <button key={q.key} type="button" aria-pressed={q.on} onClick={q.toggle} style={chipStyle(q.on)}>{q.label}</button>
            ))}
          </div>
          {tags.length > 0 && (
            <div role="group" aria-label={t.tags.label} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {tags.map(tg => (
                <button key={tg.id} type="button" aria-pressed={tag === tg.id} onClick={() => setTag(cur => cur === tg.id ? '' : tg.id)} style={chipStyle(tag === tg.id)}>#{tg.name}</button>
              ))}
            </div>
          )}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <label style={labelStyle}>{t.search.min}
              <AmountInput value={minAmount} onValueChange={setMinAmount} style={fieldStyle} />
            </label>
            <label style={labelStyle}>{t.search.max}
              <AmountInput value={maxAmount} onValueChange={setMaxAmount} style={fieldStyle} />
            </label>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <label style={labelStyle}>{t.search.frm}
              <DateField value={from} onChange={setFrom} />
            </label>
            <label style={labelStyle}>{t.search.to}
              <DateField value={to} onChange={setTo} />
            </label>
          </div>
          {memberOptions.length > 0 && (
            <div role="group" aria-label={t.search.member} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ ...labelStyle, flex: 'none' }}>{t.search.member}</span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" aria-pressed={member === 'all'} onClick={() => setMemberSel('all')} style={chipStyle(member === 'all')}>{t.search.everyone}</button>
                {memberOptions.map(o => (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={member === o.id}
                    onClick={() => setMemberSel(o.id)}
                    style={{ ...chipStyle(member === o.id), display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: '100%' }}
                  >
                    <MemberAvatar userId={o.id} userName={o.name} size={18} avatarUrl={membersById.get(o.id)?.avatar_url ?? null} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.me ? t.search.me : o.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {hasFilter && (
            <button type="button" onClick={reset} style={{ ...chipStyle(false), alignSelf: 'flex-start' }}>{t.search.reset}</button>
          )}
          </div>
        </GlassCard>
        )}
        {sumCard}
        </div>

        <div className="search-results">
        {(
          <>
            {/* The sum card already says how many; with recurring rows its count differs */}
            {(isDesktop || hasFilter || results.length === 0) && (parts.length === 0 || (sums && sums.recurring > 0)) && <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', margin: 0 }}>
              {isFetching && !data ? '…' : !hasFilter ? t.dashboard.recentTransactions : results.length === 0 ? t.search.none : t.search.count.replace('{n}', String(total))}
            </p>}
            {(() => {
              const days = groupByDay(results, r => r.date, r => (r.isTransfer ? 0 : r.type === 'income' ? r.amount : -r.amount))
              // Search spans months and years: on the desktop each day names its month, on the phone one heading does (M9)
              const monthOf = (date: string) => new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(new Date(date + 'T12:00:00'))
              const dayCard = (group: (typeof days)[number]) => {
                const { dayNum, weekday, full } = dayHeaderParts(group.date, locale)
                return (
                    <DayCard key={group.date} dayNum={dayNum} weekday={isDesktop ? `${weekday} · ${monthOf(group.date)}` : weekday} full={full} longDay summary={daySummary(group.items.filter(r => !r.isTransfer).length, signedAmount(group.total, formatAmount))}>
                      {group.items.map(r => {
                        const label = r.isFixed ? parseDescription(r.description, 1).label : r.description ?? ''
                        const income = r.type === 'income'
                        const owner = memberOptions.length > 0 ? membersById.get(r.userId) : undefined
                        return (
                          <DenseRow key={r.id} onClick={r.userId === user?.id ? () => openRow(r) : undefined}>
                            {owner && (
                              <span role="img" aria-label={owner.name} title={owner.name} style={{ display: 'inline-flex', flexShrink: 0 }}>
                                <MemberAvatar userId={owner.id} userName={owner.name} size={24} avatarUrl={owner.avatar_url} />
                              </span>
                            )}
                            {(() => {
                              // Category icon like every other list; an income without a category gets the income arrow
                              if (r.isTransfer) return <TransferIcon />
                              const cat = ownCategory(categories, r)
                              const color = cat?.color ?? (income ? 'var(--aurora-emerald)' : '#9D84D4')
                              const Icon = cat ? (CATEGORY_ICON_MAP[cat.icon] ?? Tag) : income ? ArrowUp : Tag
                              return (
                                <div className="row-icon" style={{ width: 38, height: 38, borderRadius: 12, background: cat ? cat.color + '25' : 'color-mix(in srgb, ' + color + ' 15%, transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                  <Icon size={17} color={color} strokeWidth={1.8} />
                                </div>
                              )
                            })()}
                            <div className="row-text" style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: "'Manrope', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)' }}>
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label || (r.isTransfer ? t.household.transfer : '—')}</span>
                                {r.isFixed && <Repeat size={11} color="var(--aurora-faint)" aria-label={t.search.fixed} />}
                              </div>
                              {(r.isTransfer || r.categoryName) && (
                                <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.isTransfer ? transferNote(r.type, r.userId) : r.categoryName}</div>
                              )}
                            </div>
                            <div className="row-amount" style={{ fontFamily: "'Outfit', sans-serif", fontSize: 15, fontWeight: 700, color: r.isTransfer ? 'var(--aurora-lo)' : income ? 'var(--aurora-emerald)' : 'var(--aurora-expense)', whiteSpace: 'nowrap' }}>
                              {r.isTransfer ? '' : income ? '+' : '\u2212'}{formatAmount(r.amount)}
                            </div>
                          </DenseRow>
                        )
                      })}
                    </DayCard>
                )
              }
              if (isDesktop) return <div style={{ display: 'flex', flexDirection: 'column' }}>{days.map(dayCard)}</div>
              return [...new Set(days.map(g => g.date.slice(0, 7)))].map(ym => {
                const title = monthOf(`${ym}-01`)
                return (
                  <section key={ym}>
                    <h2 className="card-title" style={{ margin: '4px 4px 10px' }}>{title.charAt(0).toLocaleUpperCase(locale) + title.slice(1)}</h2>
                    <div className="day-list">{days.filter(g => g.date.startsWith(ym)).map(dayCard)}</div>
                  </section>
                )
              })
            })()}
            {results.length < total && (
              <button type="button" onClick={() => setPaging({ key: filterKey, limit: limit + PAGE })} style={{ ...chipStyle(false), alignSelf: 'center' }}>{t.search.more}</button>
            )}
          </>
        )}
        </div>
      </div>
      {editing && <EditTransactionDialog key={editing.id} tx={editing} onClose={() => setEditing(null)} onChanged={() => qc.invalidateQueries({ queryKey: ['search'] })} />}
    </div>
  )
}
