import { useEffect, useRef, useState } from 'react'
import { showErrorToast } from '../lib/toastStore'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, ChevronLeft, ChevronRight, Download, Tag } from 'lucide-react'
import { GlassCard } from '../components/GlassCard'
import { QueryError, Skeleton } from '../components/QueryState'
import { getMonthlySeries } from '../api/transactions'
import { annualCsv, annualRows, monthsUpTo, savingsRatePct, yearCategories, yearTotals } from '../utils/annual'
import { useFormatters } from '../hooks/useFormatters'
import { useTranslation } from '../i18n'
import { useCategories } from '../hooks/useCategories'
import { CATEGORY_ICON_MAP } from '../utils/categoryIcons'
import { YearRecapTiles } from '../components/YearRecapTiles'
import { recapYear } from '../utils/yearRecap'
import { trackingStartOf } from '../utils/trackingStart'
import { useAuth } from '../context/AuthContext'

const th: React.CSSProperties = { fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 700, color: 'var(--aurora-faint)', padding: '6px 6px', textAlign: 'right' }
const td: React.CSSProperties = { fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-hi)', padding: '7px 6px', textAlign: 'right', whiteSpace: 'nowrap' }
// The card is translucent glass like the other cards, so the first column can't be sticky (it would show the scrolled cells through it).
const stickyCol: React.CSSProperties = { textAlign: 'left' }
const statLabel: React.CSSProperties = { fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 700, color: 'var(--aurora-faint)', marginBottom: 4 }
const sectionTitle: React.CSSProperties = { fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', margin: 0 }

function downloadCsv(content: string, filename: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8;' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function AnnualPage({ scope }: { scope: 'personal' | 'family' }) {
  const { t, locale } = useTranslation()
  const { formatAmount, formatPercent, currency } = useFormatters()
  const nowDate = new Date()
  const currentYear = nowDate.getFullYear()
  const currentMonthKey = `${currentYear}-${String(nowDate.getMonth() + 1).padStart(2, '0')}`
  const [year, setYear] = useState(currentYear)
  const { categories: userCategories } = useCategories()
  const { user } = useAuth()
  // December and January: the year's recap above the figures
  const showRecap = recapYear(nowDate) === year
  // Icon and colour of a yearly category row, matched by name like the series itself
  const categoryLook = (name: string, color: string | null) => {
    const cat = userCategories.find(c => c.type !== 'income' && c.name.trim().toLowerCase() === name.trim().toLowerCase())
    return { Icon: CATEGORY_ICON_MAP[cat?.icon ?? ''] ?? Tag, color: color ?? cat?.color ?? 'var(--accent-color, var(--aurora-violet))' }
  }

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['monthlySeries', `${year}-01`, `${year}-12`, scope, 'categories'],
    queryFn: () => getMonthlySeries(`${year}-01`, `${year}-12`, scope, 'categories'),
  })
  const months = monthsUpTo(data?.months ?? [], currentMonthKey)
  const totals = yearTotals(months)
  const categories = yearCategories(months)
  const maxCat = Math.max(1, ...categories.map(c => c.total))
  const balance = totals.income - totals.expense
  const rate = savingsRatePct(totals.income, totals.expense)
  // The chart always spans January–December so it reads as a year: months
  // before tracking began are a dashed line, months still to come are empty.
  // The table starts at the first month with data (empty rows were noise).
  const allRows = annualRows(year, months)
  const firstWithData = allRows.findIndex(r => !r.empty)
  const rows = firstWithData > 0 ? allRows.slice(firstWithData) : allRows
  const isFutureMonth = (key: string) => key > currentMonthKey
  const trackingMonth = (trackingStartOf(user) ?? '').slice(0, 7)
  const beforeTracking = (index: number) => trackingMonth
    ? `${year}-${String(index + 1).padStart(2, '0')}` < trackingMonth
    : firstWithData === -1 || index < firstWithData
  const compactSigned = (v: number) => `${v >= 0 ? '+' : '\u2212'}${new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0 }).format(Math.abs(v))}`
  const shortMonth = (i: number) => {
    const m = new Intl.DateTimeFormat(locale, { month: 'short' }).format(new Date(year, i, 15)).replace(/\.$/, '')
    return m.charAt(0).toLocaleUpperCase(locale) + m.slice(1)
  }
  // R2: the month picked in the chart (only highlights it here, the app's month stays)
  const [picked, setPicked] = useState<string | null>(null)
  useEffect(() => {
    if (!picked) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setPicked(null) }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [picked])
  // Desktop: resting the mouse on a month shows it the same way; a click keeps it
  const [hovered, setHovered] = useState<string | null>(null)
  const shown = picked ?? hovered
  const pickedRow = shown ? allRows.find(r => r.month === shown) ?? null : null
  // "Apríl – December": the months the year card covers, when not the whole year
  const lastIndex = year === currentYear ? nowDate.getMonth() : 11
  const monthWord = (i: number) => locale.startsWith('en') ? t.months[i] : t.months[i].toLocaleLowerCase(locale)
  const yearRange = firstWithData > 0 || (firstWithData === 0 && lastIndex < 11)
    ? `${monthWord(Math.max(0, firstWithData))} – ${monthWord(lastIndex)}`
    : null
  const signed = (v: number) => `${v >= 0 ? '+' : '\u2212'}${formatAmount(Math.abs(v))}`
  const dash = <><span aria-hidden="true">—</span><span className="sr-only">{formatAmount(0)}</span></>

  function exportCsv() {
    downloadCsv(
      annualCsv(year, months, {
        month: t.annual.month, income: t.dashboard.income, expense: t.dashboard.expenses, balance: t.annual.balance,
        category: t.annual.category, amount: t.annual.amount, total: t.annual.total, monthNames: t.months, noCategory: t.annual.noCategory,
      }),
      `finvu-rocny-prehlad-${year}.csv`,
    )
  }

  const [exportOpen, setExportOpen] = useState(false)
  const [pdfBusy, setPdfBusy] = useState(false)
  const exportRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!exportOpen) return
    const away = (e: MouseEvent) => { if (!exportRef.current?.contains(e.target as Node)) setExportOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setExportOpen(false) }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [exportOpen])

  async function exportPdf() {
    setPdfBusy(true)
    try {
      const { generateAnnualPdf } = await import('../lib/annualPdf')
      const who = scope === 'family' && user?.household?.name ? `Rodina ${user.household.name}` : (user?.name ?? t.annual.title)
      const label = (i: number) => t.months[i]
      await generateAnnualPdf({
        title: `${who} · ${year}`,
        generated: `Finvu · ${new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'numeric', year: 'numeric' }).format(new Date())}`,
        fileName: `finvu-rocny-prehlad-${year}.pdf`,
        locale, currency,
        chart: allRows.map(r => ({ label: label(r.index), income: r.income, expense: r.expense, empty: r.empty || beforeTracking(r.index) || isFutureMonth(r.month) })),
        table: rows.map(r => ({ label: label(r.index), income: r.income, expense: r.expense, empty: r.empty })),
        categories: categories.map(c => ({ name: c.name || t.annual.noCategory, total: c.total })),
        totals: { income: totals.income, expense: totals.expense, rate },
        labels: {
          income: t.dashboard.income, expense: t.dashboard.expenses, balance: t.annual.balance, rate: t.annual.rate,
          month: t.annual.month, total: t.annual.total, category: t.annual.category, amount: t.annual.amount, share: '%',
        },
      })
    } catch {
      showErrorToast(t.annual.exportPdfFailed)
    } finally {
      setPdfBusy(false)
    }
  }

  const yearBtn = (color: string, enabled: boolean): React.CSSProperties => ({ width: 26, height: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', border: 'none', cursor: enabled ? 'pointer' : 'default', color, borderRadius: 7 })

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '16px 16px var(--page-pad-bottom-nofab)' }}>
      <div style={{ maxWidth: 1200, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <h1 style={{ fontFamily: "'Outfit', sans-serif", fontSize: 20, fontWeight: 700, color: 'var(--aurora-hi)', margin: 0 }}>{t.annual.title}</h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {/* Export sits next to the year it exports; V1: PDF report or CSV table */}
          <div ref={exportRef} style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setExportOpen(v => !v)}
              disabled={months.length === 0 || pdfBusy}
              aria-haspopup="menu"
              aria-expanded={exportOpen}
              style={{ opacity: months.length === 0 ? 0.45 : 1, display: 'inline-flex', alignItems: 'center', gap: 6, height: 34, padding: '0 12px', borderRadius: 20, border: '1px solid transparent', background: 'var(--aurora-glass)', color: 'var(--aurora-lo)', fontWeight: 600, fontSize: 12, cursor: months.length === 0 ? 'default' : 'pointer', fontFamily: "'Manrope', sans-serif", whiteSpace: 'nowrap' }}
            >
              <Download size={14} /> {t.annual.export} <ChevronDown size={13} />
            </button>
            {exportOpen && (
              <div role="menu" style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, zIndex: 30, minWidth: 200, padding: 6, borderRadius: 14, background: 'var(--aurora-panel)', border: '1px solid var(--aurora-gline)', boxShadow: 'var(--aurora-card-shadow)' }}>
                {([
                  [t.annual.exportPdf, t.annual.exportPdfSub, () => void exportPdf()],
                  [t.annual.exportCsv, t.annual.exportCsvSub, exportCsv],
                ] as const).map(([title, sub, run]) => (
                  <button key={title} type="button" role="menuitem" className="annual-export-item"
                    onClick={() => { setExportOpen(false); run() }}
                    style={{ display: 'block', width: '100%', textAlign: 'left', padding: '9px 12px', borderRadius: 10, border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}>
                    <span style={{ display: 'block', fontSize: 13, fontWeight: 700, color: 'var(--aurora-hi)' }}>{title}</span>
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--aurora-faint)' }}>{sub}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 2, background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 20, padding: 3, flexShrink: 0 }}>
            <button type="button" className="hit-44" aria-label={t.common.prevYear} title={t.common.prevYear} onClick={() => setYear(y => y - 1)}
              style={yearBtn('var(--aurora-lo)', true)}
              onMouseEnter={e => { e.currentTarget.style.background = 'var(--aurora-hover)' }}
              onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}
            ><ChevronLeft size={14} /></button>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--aurora-hi)', fontFamily: "'Manrope', sans-serif", whiteSpace: 'nowrap', padding: '0 8px', minWidth: 96, textAlign: 'center' }}>{year}</span>
            <button type="button" className="hit-44" aria-label={t.common.nextYear} title={t.common.nextYear} onClick={() => setYear(y => y + 1)} disabled={year >= currentYear}
              style={yearBtn(year >= currentYear ? 'var(--aurora-faint)' : 'var(--aurora-lo)', year < currentYear)}
              onMouseEnter={e => { if (year < currentYear) e.currentTarget.style.background = 'var(--aurora-hover)' }}
              onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}
            ><ChevronRight size={14} /></button>
          </div>
          </div>
        </div>

        {isLoading ? (
          <div role="status" aria-busy="true" aria-label={t.common.loading} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <GlassCard radius={18} style={{ padding: '14px 16px', display: 'flex', gap: 16 }}>
              {[0, 1, 2].map(i => (
                <div key={i} style={{ flex: '1 1 120px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <Skeleton width="50%" height={10} />
                  <Skeleton width="80%" height={18} />
                </div>
              ))}
            </GlassCard>
            <GlassCard radius={18} style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} height={14} />)}
            </GlassCard>
          </div>
        ) : isError ? (
          <QueryError onRetry={refetch} />
        ) : (
          <>
          {/* R1: one year card, the totals on top and (December, January) the year's facts under a rule */}
          <GlassCard radius={18} style={{ padding: '14px 16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, marginBottom: 12 }}>
            <h2 style={{ fontFamily: "'Outfit', sans-serif", fontSize: 15, fontWeight: 700, color: 'var(--aurora-hi)', margin: 0 }}>{t.annual.yearTitle.replace('{year}', String(year))}</h2>
            {yearRange && <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-lo)', whiteSpace: 'nowrap' }}>{yearRange}</span>}
          </div>
          <div className="annual-stats">
            {([
              [t.dashboard.income, `+${formatAmount(totals.income)}`, 'var(--aurora-emerald)'],
              [t.dashboard.expenses, `\u2212${formatAmount(totals.expense)}`, 'var(--aurora-expense)'],
              [t.annual.balance, signed(balance), balance >= 0 ? 'var(--aurora-emerald)' : 'var(--aurora-rose)'],
              ...(rate !== null ? [[t.dashboard.savingsRate, formatPercent(rate), 'var(--aurora-hi)']] : []),
            ] as [string, string, string][]).map(([label, value, color]) => (
              <div key={label} style={{ minWidth: 0 }}>
                <div style={statLabel}>{label}</div>
                <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 20, fontWeight: 700, color, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{value}</div>
              </div>
            ))}
          </div>
          {showRecap && months.length > 0 && <YearRecapTiles year={year} months={months} scope={scope} trackingStart={trackingStartOf(user)} />}
          </GlassCard>

          <div className="annual-grid">
            <GlassCard radius={18} style={{ padding: '14px 14px 12px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <p id="annual-chart-title" style={sectionTitle}>{t.annual.chartTitle}</p>
                {/* The picked month in words; the bars alone did not show what was chosen */}
                <p aria-live="polite" style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-lo)', margin: '4px 0 0', minHeight: 17 }}>
                  {pickedRow && <>
                    <b style={{ color: 'var(--aurora-hi)' }}>{t.months[pickedRow.index]}</b>
                    {' · '}{t.annual.pickIncome} <b style={{ color: 'var(--aurora-emerald)' }}>{formatAmount(pickedRow.income)}</b>
                    {' · '}{t.annual.pickExpense} <b style={{ color: 'var(--aurora-hi)' }}>{formatAmount(pickedRow.expense)}</b>
                    {' · '}{t.annual.pickBalance} <b style={{ color: pickedRow.balance >= 0 ? 'var(--aurora-emerald)' : 'var(--aurora-rose)' }}>{signed(pickedRow.balance)}</b>
                  </>}
                </p>
              </div>
              <div role="group" aria-labelledby="annual-chart-title" aria-description={t.annual.chartAria.replace('{year}', String(year))} onPointerLeave={() => setHovered(null)} style={{ display: 'flex', alignItems: 'stretch', gap: 2, flex: 1, minHeight: 190 }}>
                {allRows.map(r => {
                  const name = t.months[r.index]
                  const future = isFutureMonth(r.month)
                  const untracked = r.empty && !future && beforeTracking(r.index)
                  const label = r.empty
                    ? t.annual.barAriaEmpty.replace('{month}', name)
                    : t.annual.barAria.replace('{month}', name).replace('{income}', formatAmount(r.income)).replace('{expense}', formatAmount(r.expense))
                  const on = shown === r.month
                  const dim = shown !== null && !on
                  return (
                    <button
                      key={r.month} type="button" disabled={r.empty} aria-pressed={on} aria-label={label}
                      title={r.empty ? label : picked === r.month ? t.annual.pickHint : undefined}
                      onPointerEnter={e => { if (e.pointerType === 'mouse' && !r.empty) setHovered(r.month) }}
                      onClick={() => setPicked(picked === r.month ? null : r.month)}
                      style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: 0, background: 'transparent', border: 'none', cursor: r.empty ? 'default' : 'pointer', font: 'inherit', color: 'inherit' }}
                    >
                      <div aria-hidden="true" style={{ flex: 1, width: '100%', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 2, borderBottom: '1px solid var(--aurora-gline)', opacity: dim ? 0.32 : 1, transition: 'opacity .15s ease' }}>
                        {untracked ? (
                          <div style={{ width: '70%', maxWidth: 28, borderBottom: '2px dashed var(--aurora-gline)', marginBottom: 3 }} />
                        ) : !future && (
                          <>
                            <div style={{ width: '38%', maxWidth: 14, height: `max(2px, ${r.incomePct}%)`, borderRadius: '3px 3px 0 0', background: 'var(--aurora-emerald)', opacity: r.income > 0 ? 1 : 0.35 }} />
                            <div style={{ width: '38%', maxWidth: 14, height: `max(2px, ${r.expensePct}%)`, borderRadius: '3px 3px 0 0', background: 'var(--aurora-expense-bar)', opacity: r.expense > 0 ? 1 : 0.35 }} />
                          </>
                        )}
                      </div>
                      <span aria-hidden="true" style={{ fontFamily: "'Manrope', sans-serif", fontSize: 11, color: r.empty ? 'var(--aurora-faint)' : on ? 'var(--aurora-hi)' : 'var(--aurora-lo)', fontWeight: on ? 700 : 400, opacity: r.empty ? 0.6 : 1, whiteSpace: 'nowrap', overflow: 'hidden', maxWidth: '100%' }}>{shortMonth(r.index)}</span>
                      {/* The month's result under its bars (it was only in the table) */}
                      <span aria-hidden="true" className="annual-bar-balance" style={{ fontFamily: "'Outfit', sans-serif", fontSize: 10.5, fontWeight: 700, color: r.empty ? 'transparent' : r.balance >= 0 ? 'var(--aurora-emerald)' : 'var(--aurora-rose)', whiteSpace: 'nowrap', overflow: 'hidden', maxWidth: '100%' }}>{r.empty ? '·' : compactSigned(r.balance)}</span>
                    </button>
                  )
                })}
              </div>
              <div aria-hidden="true" style={{ display: 'flex', gap: 16, fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-lo)' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--aurora-emerald)' }} />{t.dashboard.income}</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--aurora-expense-bar)' }} />{t.dashboard.expenses}</span>
              </div>
            </GlassCard>

            <GlassCard className="annual-table-card" radius={18} style={{ padding: '8px 16px', overflowX: 'auto' }}>
              <table className="annual-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <caption className="sr-only">{t.annual.title} {year}</caption>
                <thead>
                  <tr>
                    <th scope="col" style={{ ...th, ...stickyCol }}>{t.annual.month}</th>
                    <th scope="col" style={th}>{t.dashboard.income}</th>
                    <th scope="col" style={th}>{t.dashboard.expenses}</th>
                    <th scope="col" style={th}>{t.annual.balance}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => {
                    const faint = r.empty ? { color: 'var(--aurora-faint)', opacity: 0.6 } : null
                    return (
                      <tr key={r.month} style={{ borderTop: '1px solid var(--aurora-gline)', background: shown === r.month ? 'var(--aurora-glass)' : undefined, fontWeight: shown === r.month ? 700 : undefined }}>
                        <th scope="row" style={{ ...td, ...stickyCol, fontWeight: shown === r.month ? 700 : 500, ...faint }}>{t.months[r.index]}</th>
                        <td style={{ ...td, color: 'var(--aurora-emerald)', ...faint }}>{r.income > 0 ? formatAmount(r.income) : dash}</td>
                        <td style={{ ...td, color: 'var(--aurora-expense)', ...faint }}>{r.expense > 0 ? `\u2212${formatAmount(r.expense)}` : dash}</td>
                        <td style={{ ...td, fontWeight: 700, color: r.balance >= 0 ? 'var(--aurora-hi)' : 'var(--aurora-rose)', ...faint }}>{r.empty ? dash : signed(r.balance)}</td>
                      </tr>
                    )
                  })}
                  <tr style={{ borderTop: '2px solid var(--aurora-gline)' }}>
                    <th scope="row" style={{ ...td, ...stickyCol, fontWeight: 700 }}>{t.annual.total}</th>
                    <td style={{ ...td, fontWeight: 700, color: 'var(--aurora-emerald)' }}>{formatAmount(totals.income)}</td>
                    <td style={{ ...td, fontWeight: 700, color: 'var(--aurora-expense)' }}>{totals.expense > 0 ? `\u2212${formatAmount(totals.expense)}` : dash}</td>
                    <td style={{ ...td, fontWeight: 700 }}>{signed(balance)}</td>
                  </tr>
                </tbody>
              </table>
            </GlassCard>
          </div>

          {categories.length > 0 && (
            <GlassCard radius={18} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', margin: 0 }}>{t.annual.categories}</p>
              {categories.map(c => {
                const look = c.name ? categoryLook(c.name, c.color) : { Icon: Tag, color: 'var(--aurora-amber)' }
                return (
                <div key={c.name} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 28, height: 28, borderRadius: 9, background: `color-mix(in srgb, ${look.color} 16%, transparent)`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <look.Icon size={14} color={look.color} strokeWidth={1.8} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontFamily: "'Manrope', sans-serif", fontSize: 13, color: c.name ? 'var(--aurora-hi)' : 'var(--aurora-amber)' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name || t.annual.noCategory}</span>
                    <span style={{ whiteSpace: 'nowrap', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                      {formatAmount(c.total)} <span style={{ fontWeight: 500, color: 'var(--aurora-faint)', display: 'inline-block', minWidth: 40, textAlign: 'right' }}>{formatPercent(totals.expense > 0 ? (c.total / totals.expense) * 100 : 0)}</span>
                    </span>
                  </div>
                  {/* Each category in its own colour with its icon, like the donut on Prehľad */}
                  <div style={{ height: 6, borderRadius: 4, background: 'var(--aurora-glass)', marginTop: 4 }}>
                    <div style={{ height: 6, borderRadius: 4, width: `${(c.total / maxCat) * 100}%`, background: look.color }} />
                  </div>
                  </div>
                </div>
                )
              })}
            </GlassCard>
          )}

          </>
        )}

      </div>
    </div>
  )
}
