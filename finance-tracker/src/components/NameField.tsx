import { useState } from 'react'
import { Tag } from 'lucide-react'
import type { Category } from '../types'
import { CATEGORY_ICON_MAP } from '../utils/categoryIcons'

export interface NameOption { name: string; category?: Category }

/**
 * The transaction's name, right under the amount (K2): a full-width field with
 * a small label above a value in body size. It is what the list shows, so it
 * is not a small optional note at the end of the date row. While it is being
 * typed, names used before can be picked under it.
 */
export function NameField({ label, placeholder, value, onChange, suggestions = [], onPick }: {
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
  suggestions?: NameOption[]
  onPick?: (option: NameOption) => void
}) {
  // Only while typing: a form that opens with a name, or a picked one, stays quiet
  const [typing, setTyping] = useState(false)
  return (
    <div onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setTyping(false) }}>
      <label className="name-field" style={{ display: 'block', background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 14, padding: '8px 14px 9px', cursor: 'text' }}>
        <span style={{ display: 'block', fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', marginBottom: 2 }}>{label}</span>
        <input
          type="text"
          value={value}
          placeholder={placeholder}
          onChange={e => { setTyping(true); onChange(e.target.value) }}
          style={{ width: '100%', padding: 0, background: 'transparent', border: 'none', outline: 'none', color: 'var(--aurora-hi)', fontFamily: "'Manrope', sans-serif", fontSize: 15, fontWeight: 600 }}
        />
      </label>
      {typing && suggestions.length > 0 && (
        <div className="name-options">
          {suggestions.map(s => {
            const Icon = CATEGORY_ICON_MAP[s.category?.icon ?? ''] ?? Tag
            return (
              <button
                key={s.name} type="button"
                // Keeps the focus in the field: losing it would close the list before the click
                onPointerDown={e => e.preventDefault()}
                onClick={() => { setTyping(false); onPick?.(s) }}
              >
                <Icon size={18} strokeWidth={1.8} color={s.category?.color ?? 'var(--aurora-lo)'} aria-hidden />
                <b>{s.name}</b>
                {s.category && <span>{s.category.name}</span>}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
