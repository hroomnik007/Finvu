import { Hash } from 'lucide-react'
import type { Tag } from '../types'
import { useTranslation } from '../i18n'

/**
 * Trip / project tag of an expense (N7): "Bez štítku" and the user's tags as
 * chips. Hidden until the user has a tag (they are made in Kategórie → Štítky).
 */
export function TagPicker({ tags, value, onChange }: { tags: Tag[]; value: string; onChange: (id: string) => void }) {
  const { t } = useTranslation()
  if (tags.length === 0) return null
  const chip = (id: string, label: string) => {
    const on = value === id
    return (
      <button key={id || 'none'} type="button" aria-pressed={on} onClick={() => onChange(id)}
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 4, padding: '5px 10px', borderRadius: 99, flexShrink: 0,
          fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap',
          border: `1px solid ${on ? 'var(--aurora-violet)' : 'var(--aurora-gline)'}`,
          background: on ? 'color-mix(in srgb, var(--aurora-violet) 18%, transparent)' : 'var(--aurora-glass)',
          color: on ? 'var(--aurora-hi)' : 'var(--aurora-lo)',
        }}>
        {id && <Hash size={11} aria-hidden="true" />}{label}
      </button>
    )
  }
  return (
    <div role="group" aria-label={t.tags.label} style={{ display: 'flex', gap: 6, overflowX: 'auto', padding: '1px 1px 3px' }}>
      {chip('', t.tags.none)}
      {tags.map(tag => chip(tag.id, tag.name))}
    </div>
  )
}
