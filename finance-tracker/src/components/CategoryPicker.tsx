import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronUp, LayoutGrid, Tag } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { CATEGORY_ICON_MAP } from '../utils/categoryIcons'
import { useTranslation } from '../i18n'
import { CHIP_GAP, CHIP_WIDTH, wholeChipWidth } from '../utils/chipWidth'

export function CategoryCircle({ icon: Icon, label, selected, accent, accent2 = accent, tint, onClick }: {
  icon: LucideIcon; label: string; selected: boolean; accent: string; accent2?: string
  /** Icon colour while not selected (the category's own colour, so same-icon categories differ) */
  tint?: string
  onClick: () => void
}) {
  return (
    <button
      type="button" onClick={onClick} aria-pressed={selected}
      data-selected={selected || undefined}
      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, flexShrink: 0, background: 'none', border: 'none', cursor: 'pointer', padding: 0, width: `var(--chip-w, ${CHIP_WIDTH}px)`, scrollSnapAlign: 'start' }}
    >
      <div style={{
        width: 42, height: 42, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: selected ? `linear-gradient(135deg,${accent},${accent2})` : 'var(--aurora-glass)',
        border: selected ? '1px solid transparent' : '1px solid transparent',
      }}>
        <Icon size={18} color={selected ? '#fff' : tint ?? 'var(--aurora-lo)'} strokeWidth={1.8} />
      </div>
      <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, color: selected ? 'var(--aurora-hi)' : 'var(--aurora-lo)', textAlign: 'center', lineHeight: 1.2, maxWidth: '100%', overflowWrap: 'break-word', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{label}</span>
    </button>
  )
}

export interface PickerCategory { id?: string; name: string; icon?: string | null; color: string }

/**
 * Category choice for the add forms. Folded, the categories sit in one row that scrolls
 * sideways by whole chips (most used first), so the form and the number pad fit one
 * phone screen. The last chip ("All") unfolds a grid of everything;
 * picking from the grid folds it back.
 */
export function CategoryPicker({ categories, selectedId, onPick, gradient = false, extra }: {
  categories: PickerCategory[]
  selectedId: string
  onPick: (id: string) => void
  /** Selected chip uses a two-tone gradient of the category colour (dashboard forms). */
  gradient?: boolean
  /** Extra chip after the categories, e.g. "+ New category". */
  extra?: React.ReactNode
}) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const [chipWidth, setChipWidth] = useState(CHIP_WIDTH)
  const rowRef = useRef<HTMLDivElement>(null)

  // Chips stretch so that a whole number of them fills the row: no category is cut in half
  useLayoutEffect(() => {
    const el = rowRef.current
    if (!el || expanded) return
    const fit = () => setChipWidth(wholeChipWidth(el.clientWidth))
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [expanded])

  // A mouse wheel only scrolls vertically and the row hides its scrollbar, so
  // without a touchpad the folded row could only be moved with Shift + wheel.
  // Turn a vertical turn into a sideways scroll while the row can still move.
  useEffect(() => {
    const el = rowRef.current
    if (!el || expanded) return
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return
      const max = el.scrollWidth - el.clientWidth
      if (max <= 0) return
      const next = Math.min(max, Math.max(0, el.scrollLeft + e.deltaY))
      if (next === el.scrollLeft) return
      e.preventDefault()
      el.scrollLeft = next
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [expanded])

  // Keep the chosen category in view in the folded row (suggestion, edit, pick from the grid).
  // Only the row scrolls sideways: scrollIntoView would also move the modal.
  useEffect(() => {
    const el = rowRef.current
    if (!el || expanded || !selectedId) return
    const chip = el.querySelector<HTMLElement>('[data-selected]')
    if (!chip) return
    const left = chip.offsetLeft - el.offsetLeft
    if (left < el.scrollLeft || left + chip.offsetWidth > el.scrollLeft + el.clientWidth) {
      el.scrollTo({ left, behavior: 'smooth' })
    }
  }, [selectedId, expanded])

  const toggle = (
    <CategoryCircle
      icon={expanded ? ChevronUp : LayoutGrid}
      label={expanded ? t.common.fewerCategories : t.common.allCategories}
      selected={false} accent="var(--aurora-violet)"
      onClick={() => setExpanded(e => !e)}
    />
  )
  const chips = (
    <>
      {categories.map(c => (
        <CategoryCircle
          key={c.id}
          icon={CATEGORY_ICON_MAP[c.icon ?? ''] ?? Tag}
          label={c.name}
          selected={selectedId === c.id}
          accent={c.color} accent2={gradient ? c.color : undefined} tint={c.color}
          onClick={() => { onPick(c.id ?? ''); setExpanded(false) }}
        />
      ))}
      {extra}
    </>
  )

  if (expanded) {
    return (
      <div data-testid="category-picker" style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${CHIP_WIDTH}px, 1fr))`, justifyItems: 'center', gap: '10px 4px', padding: '2px 2px 4px' }}>
        {chips}
        {toggle}
      </div>
    )
  }

  // "All" stays pinned at the right edge, so it is visible even when the
  // categories fit the row exactly and nothing hints that more exist.
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 4, padding: '2px 2px 4px' }}>
      <div
        ref={rowRef}
        data-testid="category-picker"
        style={{ display: 'flex', flex: 1, minWidth: 0, flexWrap: 'nowrap', gap: CHIP_GAP, overflowX: 'auto', scrollbarWidth: 'none', scrollSnapType: 'x mandatory', '--chip-w': `${chipWidth}px` } as React.CSSProperties}
      >
        {chips}
      </div>
      {toggle}
    </div>
  )
}
