import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { closestCenter, DndContext, DragOverlay, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type CollisionDetection, type DragEndEvent, type DragOverEvent, type KeyboardCoordinateGetter } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Eye, EyeOff, GripVertical } from 'lucide-react'
import { useTranslation } from '../i18n'
import { defaultDesktop, placeCard, type ColumnCard, type DesktopLayout, type OverviewCard } from '../utils/overviewLayout'
import { GlassCard } from './GlassCard'

type Handle = Pick<ReturnType<typeof useSortable>, 'attributes' | 'listeners'>

const columnId = (i: number) => `column-${i}`
const BUDGET_TOP = 'budget-top'
const BUDGET_BOTTOM = 'budget-bottom'

// The budget only goes above or under the two columns, the other cards only into columns
const collide: CollisionDetection = args => {
  const budget = args.active.id === 'budget'
  return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter(c => String(c.id).startsWith('budget-') === budget) })
}

// Keyboard: the budget has two places only, so up and down go straight to them
const keyboardMove: KeyboardCoordinateGetter = (event, args) => {
  if (args.active !== 'budget') return sortableKeyboardCoordinates(event, args)
  const spot = event.code === 'ArrowUp' ? BUDGET_TOP : event.code === 'ArrowDown' ? BUDGET_BOTTOM : null
  const rect = spot && args.context.droppableRects.get(spot)
  if (!rect) return
  event.preventDefault()
  return { x: rect.left, y: rect.top }
}

function Chip({ name, shown, onToggle, handle, lifted }: { name: string; shown: boolean; onToggle?: () => void; handle?: Handle; lifted?: boolean }) {
  const { t } = useTranslation()
  const a = t.dashboard.arrange
  const Icon = shown ? Eye : EyeOff
  return (
    <div className={lifted ? 'board-chip is-lifted' : 'board-chip'}>
      {handle || lifted ? (
        <button type="button" className="board-grip" {...handle?.attributes} {...handle?.listeners} aria-label={`${t.common.reorder}: ${name}`}>
          <GripVertical size={16} aria-hidden /><span>{name}</span>
        </button>
      ) : <span className="board-name">{name}</span>}
      <button type="button" role="switch" aria-checked={shown} aria-label={`${a.show}: ${name}`} title={a.show} onClick={onToggle}><Icon size={18} strokeWidth={1.8} aria-hidden /></button>
    </div>
  )
}

function SortableChip({ card, name, onToggle }: { card: ColumnCard; name: string; onToggle: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: card })
  return (
    <div ref={setNodeRef} className={isDragging ? 'board-place' : undefined} style={{ transform: CSS.Transform.toString(transform), transition }}>
      <Chip name={name} shown onToggle={onToggle} handle={{ attributes, listeners }} />
    </div>
  )
}

function Column({ index, cards, children }: { index: number; cards: ColumnCard[]; children: React.ReactNode }) {
  const { setNodeRef } = useDroppable({ id: columnId(index) })
  return <SortableContext items={cards} strategy={verticalListSortingStrategy}><div ref={setNodeRef} className="board-column">{children}</div></SortableContext>
}

function BudgetSpot({ id, filled, dragging, children }: { id: string; filled: boolean; dragging: boolean; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id })
  if (!filled && !dragging) return null
  return <div ref={setNodeRef} className={isOver && !filled ? 'board-spot is-over' : filled ? undefined : 'board-spot'}>{filled && children}</div>
}

function BudgetChip({ name, onToggle }: { name: string; onToggle: () => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: 'budget' })
  return <div ref={setNodeRef} className={isDragging ? 'board-place' : undefined}><Chip name={name} shown onToggle={onToggle} handle={{ attributes, listeners }} /></div>
}

/**
 * Desktop "Usporiadať Prehľad": the page's three columns in small, a card is
 * dragged where it should stand and the page below follows at once. The budget
 * spans two columns, so it only moves above or under them; savings stay at the bottom.
 */
export function OverviewBoard({ layout, available, names, onChange, onClose }: {
  layout: DesktopLayout
  /** Cards this account can show (Sporenie only when it is turned on) */
  available: OverviewCard[]
  names: Record<OverviewCard, string>
  onChange: (layout: DesktopLayout) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const a = t.dashboard.arrange
  const box = useRef<HTMLElement>(null)
  const [active, setActive] = useState<OverviewCard | null>(null)
  // Where the dragged card would land; the page changes on drop
  const [draft, setDraft] = useState<DesktopLayout['columns'] | null>(null)
  const columns = draft ?? layout.columns
  const shown = (c: OverviewCard) => available.includes(c) && !layout.hidden.includes(c)
  const hidden = layout.hidden.filter(c => available.includes(c))
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: keyboardMove }))

  useEffect(() => { box.current?.scrollIntoView({ block: 'nearest' }) }, [])
  useEffect(() => {
    // Escape cancels a drag first
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !active) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, onClose])

  const toggle = (c: OverviewCard) => onChange({ ...layout, hidden: layout.hidden.includes(c) ? layout.hidden.filter(x => x !== c) : [...layout.hidden, c] })
  const columnOf = (id: string) => (id.startsWith('column-') ? Number(id.slice(7)) : columns.findIndex(cards => (cards as string[]).includes(id)))

  function onDragOver({ active: from, over }: DragOverEvent) {
    if (!over || from.id === 'budget' || from.id === over.id) return
    const card = from.id as ColumnCard
    const to = columnOf(String(over.id))
    if (to < 0 || to === columnOf(card)) return
    setDraft(placeCard(columns, card, to, String(over.id).startsWith('column-') ? undefined : over.id as ColumnCard))
  }

  function onDragEnd({ active: from, over }: DragEndEvent) {
    setActive(null)
    setDraft(null)
    if (!over) return
    if (from.id === 'budget') { onChange({ ...layout, budgetTop: over.id === BUDGET_TOP }); return }
    const card = from.id as ColumnCard
    const to = columnOf(String(over.id))
    if (to < 0) return
    let next = columns
    if (over.id !== card && !String(over.id).startsWith('column-')) {
      const cards = columns[to]
      const target = over.id as ColumnCard
      // Moving down inside a column lands behind the card under the pointer
      const down = cards.includes(card) && cards.indexOf(card) < cards.indexOf(target)
      next = placeCard(columns, card, to, down ? cards[cards.indexOf(target) + 1] : target)
    }
    onChange({ ...layout, columns: next })
  }

  const column = (i: number) => (
    <Column index={i} cards={columns[i].filter(shown)}>
      {columns[i].filter(shown).map(c => <SortableChip key={c} card={c} name={names[c]} onToggle={() => toggle(c)} />)}
    </Column>
  )
  const budget = <BudgetChip name={names.budget} onToggle={() => toggle('budget')} />

  return (
    <GlassCard radius={20}>
      <section ref={box} aria-label={a.title}>
        <div className="board-head">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 className="card-title">{a.title}</h2>
            <p>{a.hint}</p>
          </div>
          <button type="button" className="soft-pill" onClick={() => onChange(defaultDesktop())}>{a.reset}</button>
          <button type="button" className="soft-pill is-filled" onClick={onClose}>{a.done}</button>
        </div>
        <DndContext sensors={sensors} collisionDetection={collide} onDragStart={e => setActive(e.active.id as OverviewCard)} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={() => { setActive(null); setDraft(null) }}>
          <div className="board">
            <div className="board-left">
              <BudgetSpot id={BUDGET_TOP} filled={shown('budget') && layout.budgetTop} dragging={active === 'budget'}>{budget}</BudgetSpot>
              <div className="board-pair">{column(0)}{column(1)}</div>
              <BudgetSpot id={BUDGET_BOTTOM} filled={shown('budget') && !layout.budgetTop} dragging={active === 'budget'}>{budget}</BudgetSpot>
            </div>
            {column(2)}
          </div>
          {createPortal(<DragOverlay>{active && <Chip name={names[active]} shown lifted />}</DragOverlay>, document.body)}
        </DndContext>
        {shown('savings') && <div style={{ marginTop: 10 }}><Chip name={names.savings} shown onToggle={() => toggle('savings')} /></div>}
        <div className="board-hidden">
          <b>{a.hiddenCards}</b>
          {hidden.length === 0 ? <span>{a.noneHidden}</span> : hidden.map(c => <Chip key={c} name={names[c]} shown={false} onToggle={() => toggle(c)} />)}
        </div>
      </section>
    </GlassCard>
  )
}
