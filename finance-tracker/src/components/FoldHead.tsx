import { ChevronDown } from 'lucide-react'

/** Title row of a card that folds: the whole row opens and closes it, the chevron shows the state. */
export function FoldHead({ title, open, onToggle }: { title: string; open: boolean; onToggle: () => void }) {
  return (
    <h3 style={{ margin: 0 }}>
      <button type="button" className="fold-btn" aria-expanded={open} onClick={onToggle}>
        <span className="card-title" style={{ flex: 1, minWidth: 0 }}>{title}</span>
        <ChevronDown size={16} aria-hidden style={{ flexShrink: 0, color: 'var(--aurora-lo)', transform: open ? 'rotate(180deg)' : 'none' }} />
      </button>
    </h3>
  )
}
