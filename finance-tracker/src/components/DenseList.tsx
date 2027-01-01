import { useState, type CSSProperties, type ReactNode } from 'react'
import { freshAge } from '../lib/freshRows'
import { useLongPress } from '../hooks/useLongPress'

/** Day header for grouped lists: "18 Nedeľa" left, "2 transakcie · −35,60 €" right (from two transactions on: with one it would repeat the row under it); the same side padding as the rows, so the day total lines up with the amounts. */
export function DayHeader({ dayNum, weekday, full, summary, action }: { dayNum: number; weekday: string; full: string; summary?: string; action?: ReactNode }) {
  return (
    <div className="day-head">
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, position: 'relative' }} title={full}>
        <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 17, fontWeight: 700, color: 'var(--aurora-hi)' }}>{dayNum}</span>
        <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)' }}>{weekday}</span>
        <span className="sr-only">{full}</span>
      </div>
      <span style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
        {summary && <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', whiteSpace: 'nowrap' }}>{summary}</span>}
        {action}
      </span>
    </div>
  )
}

/** One card per group; direct children are separated by thin dividers (see .dense-card in index.css). */
export function DenseCard({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <div className="dense-card" role="list" style={style}>{children}</div>
}

/** One day of a list as one card: the day on top, its rows under it without a line in between (NV). On a wide
    screen the day stands left of its one-line rows (L1, .day-card in index.css); `longDay` for a header with the month. */
export function DayCard({ children, longDay, ...header }: Parameters<typeof DayHeader>[0] & { children: ReactNode; longDay?: boolean }) {
  return (
    <section className={longDay ? 'dense-card is-day day-card is-long' : 'dense-card is-day day-card'}>
      <DayHeader {...header} />
      <div role="list">{children}</div>
    </section>
  )
}

/** A titled group of rows as one card: "Zaplatené v decembri · 3 platby · 720 €". */
export function SectionCard({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="dense-card is-day">
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: '2px 8px', padding: '12px 14px 6px' }}>
        <h2 className="card-title">{title}</h2>
        {note && <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', fontVariantNumeric: 'tabular-nums' }}>{note}</span>}
      </div>
      <div role="list">{children}</div>
    </section>
  )
}

/** A row inside a DenseCard. Transparent: the card's glass background shows through (SwipeableRow clips its delete action to the revealed part). */
export function DenseRow({ rowId, children, onClick, selected, style, className, onLongPress }: { /** Lets a row added a moment ago light up. */ rowId?: string; children: ReactNode; onClick?: () => void; selected?: boolean; style?: CSSProperties; className?: string; onLongPress?: () => void }) {
  const press = useLongPress(onLongPress)
  // Read once: the row is mounted again under its final id and goes on from there
  const [age] = useState(() => freshAge(rowId))
  return (
    <div
      role="listitem"
      className={['dense-row', className, age !== null && 'is-fresh'].filter(Boolean).join(' ')}
      onClick={() => { if (press.consumeClick()) return; onClick?.() }}
      {...press.handlers}
      style={{
        display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px',
        cursor: onClick ? 'pointer' : undefined,
        outline: selected ? '2px solid var(--aurora-violet)' : undefined, outlineOffset: -2,
        ...(age !== null ? { animationDelay: `-${age}ms` } : {}),
        ...style,
      }}
    >
      {children}
    </div>
  )
}
