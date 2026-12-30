import { useEffect } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { useTranslation } from '../i18n'
import { Toggle } from '../pages/settings/ui'
import { moveCard, type OverviewCard, type OverviewLayout } from '../utils/overviewLayout'
import { BottomSheet } from './BottomSheet'
import { GlassCard } from './GlassCard'

/**
 * "Usporiadať Prehľad": every card with arrows and a switch, applied at once.
 * A sheet on phones and narrow windows, a panel beside the cards on a wide one.
 */
export function OverviewArranger({ layout, available, names, onChange, onClose, asPanel }: {
  layout: OverviewLayout
  /** Cards this account can show (Sporenie only when it is turned on) */
  available: OverviewCard[]
  /** The titles the cards have on the page */
  names: Record<OverviewCard, string>
  onChange: (layout: OverviewLayout) => void
  onClose: () => void
  asPanel: boolean
}) {
  const { t } = useTranslation()
  const a = t.dashboard.arrange
  const listed = layout.order.filter(c => available.includes(c))

  useEffect(() => {
    if (!asPanel) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [asPanel, onClose])

  const body = (
    <>
      <ul className="arrange-list">
        {listed.map((card, i) => {
          const name = names[card]
          const shown = !layout.hidden.includes(card)
          const arrow = (dir: -1 | 1) => (
            <button
              type="button"
              disabled={dir < 0 ? i === 0 : i === listed.length - 1}
              aria-label={`${dir < 0 ? a.up : a.down}: ${name}`}
              onClick={() => onChange({ ...layout, order: moveCard(layout.order, card, dir, available) })}
            >
              {dir < 0 ? <ArrowUp size={18} aria-hidden /> : <ArrowDown size={18} aria-hidden />}
            </button>
          )
          return (
            <li key={card}>
              <span style={{ opacity: shown ? 1 : 0.55 }}>{name}</span>
              {arrow(-1)}
              {arrow(1)}
              <Toggle
                checked={shown}
                label={`${a.show}: ${name}`}
                onChange={() => onChange({ ...layout, hidden: shown ? [...layout.hidden, card] : layout.hidden.filter(c => c !== card) })}
              />
            </li>
          )
        })}
      </ul>
      <button type="button" className="soft-pill is-filled" onClick={onClose} style={{ width: '100%', height: 50, marginTop: 14 }}>{a.done}</button>
    </>
  )

  if (!asPanel) return <BottomSheet open onClose={onClose} title={a.title}>{body}</BottomSheet>
  return (
    <GlassCard radius={20} style={{ position: 'sticky', top: 20 }}>
      <section aria-label={a.title}>
        <h2 className="card-title" style={{ marginBottom: 8 }}>{a.title}</h2>
        {body}
      </section>
    </GlassCard>
  )
}
