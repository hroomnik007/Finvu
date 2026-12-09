import { useState } from 'react'
import { Hash, Plus } from 'lucide-react'
import { GlassCard } from './GlassCard'
import { CompactModal } from './CompactModal'
import { ConfirmDialog } from './ConfirmDialog'
import { useTags } from '../hooks/useTags'
import { useFormatters } from '../hooks/useFormatters'
import { useSaveFeedback } from '../hooks/useSaveFeedback'
import { useTranslation } from '../i18n'
import { pluralText } from '../utils/plural'
import { budgetLevel, BUDGET_LEVEL_COLOR } from '../utils/budgetLevel'
import { decimalSeparator, formatAmountInput, nextAmountInput, parseAmountInput } from '../utils/amountInput'
import { SEARCH_TAG_KEY } from '../utils/searchTag'
import type { Tag } from '../types'
import type { Page } from '../App'

const inputStyle: React.CSSProperties = { width: '100%', background: 'var(--aurora-glass)', border: '1px solid var(--aurora-gline)', borderRadius: 12, padding: '10px 12px', color: 'var(--aurora-hi)', fontSize: 13, fontFamily: "'Manrope', sans-serif", outline: 'none' }
const fieldLabel: React.CSSProperties = { fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 600, color: 'var(--aurora-lo)', marginBottom: 6, display: 'block' }

/**
 * Kategórie → Štítky (N7): trips and projects across categories. Each card shows
 * what the whole trip cost (all time) against its optional budget; "Zobraziť
 * platby" opens Hľadať filtered by the tag.
 */
export function TagsSection({ onNavigate }: { onNavigate?: (page: Page) => void }) {
  const { t, locale } = useTranslation()
  const { formatAmount } = useFormatters()
  const feedback = useSaveFeedback()
  const { tags, addTag, updateTag, deleteTag } = useTags()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Tag | null>(null)
  const [name, setName] = useState('')
  const [budget, setBudget] = useState('')
  const [confirmDelete, setConfirmDelete] = useState<Tag | null>(null)

  const openAdd = () => { setEditing(null); setName(''); setBudget(''); setOpen(true) }
  const openEdit = (tag: Tag) => { setEditing(tag); setName(tag.name); setBudget(tag.budget ? formatAmountInput(tag.budget, decimalSeparator(locale)) : ''); setOpen(true) }
  const save = async () => {
    const input = { name: name.trim(), budget: parseAmountInput(budget) || null }
    try {
      if (editing) await updateTag(editing.id, input)
      else await addTag(input)
      setOpen(false)
      feedback.saved()
    } catch (err) { feedback.failed(err) }
  }
  const showPayments = (tag: Tag) => {
    try { sessionStorage.setItem(SEARCH_TAG_KEY, tag.id) } catch { /* private mode: Hľadať opens unfiltered */ }
    onNavigate?.('search')
  }

  return (
    <section aria-labelledby="tags-title" style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <h2 id="tags-title" style={{ fontFamily: "'Outfit', sans-serif", fontSize: 16, fontWeight: 700, color: 'var(--aurora-hi)', margin: 0 }}>{t.tags.title}</h2>
          <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', margin: '2px 0 0' }}>{t.tags.subtitle}</p>
        </div>
        <button type="button" onClick={openAdd}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 12, border: '1px solid var(--aurora-gline)', background: 'var(--aurora-glass)', color: 'var(--aurora-hi)', fontFamily: "'Manrope', sans-serif", fontSize: 12.5, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>
          <Plus size={14} aria-hidden="true" /> {t.tags.add}
        </button>
      </div>

      {tags.length === 0 ? (
        <GlassCard radius={16} style={{ padding: '14px 16px' }}>
          <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-lo)', margin: 0 }}>{t.tags.empty}</p>
        </GlassCard>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 240px), 1fr))', gap: 12 }}>
          {tags.map(tag => {
            const level = tag.budget ? budgetLevel(tag.spent, tag.budget) : 'ok'
            return (
              <GlassCard key={tag.id} radius={16} onClick={() => openEdit(tag)} style={{ padding: '14px 16px', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <Hash size={14} color="var(--aurora-violet-text)" aria-hidden="true" style={{ flexShrink: 0 }} />
                  <span style={{ flex: 1, minWidth: 0, fontFamily: "'Manrope', sans-serif", fontSize: 14, fontWeight: 700, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tag.name}</span>
                  <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', flexShrink: 0 }}>{pluralText(tag.count, t.tags.payments, locale)}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 19, fontWeight: 700, color: level === 'over' ? BUDGET_LEVEL_COLOR.over : 'var(--aurora-hi)' }}>{formatAmount(tag.spent)}</span>
                  {tag.budget && <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)' }}>{t.tags.ofBudget.replace('{budget}', formatAmount(tag.budget))}</span>}
                </div>
                {tag.budget && (
                  <div style={{ height: 5, borderRadius: 3, background: 'var(--aurora-gline)', overflow: 'hidden' }}>
                    <div style={{ width: `${Math.min(100, (tag.spent / tag.budget) * 100)}%`, height: '100%', borderRadius: 3, background: BUDGET_LEVEL_COLOR[level] }} />
                  </div>
                )}
                {tag.count > 0 && onNavigate && (
                  <button type="button" onClick={e => { e.stopPropagation(); showPayments(tag) }}
                    style={{ alignSelf: 'flex-start', padding: 0, border: 'none', background: 'transparent', color: 'var(--aurora-violet-text)', fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                    {t.tags.showPayments}
                  </button>
                )}
              </GlassCard>
            )
          })}
        </div>
      )}

      <CompactModal
        open={open}
        onClose={() => setOpen(false)}
        icon={Hash} iconColor="var(--aurora-violet-text)" iconBg="color-mix(in srgb, var(--aurora-violet) 16%, transparent)"
        title={editing ? t.tags.editTitle : t.tags.newTitle}
        onSubmit={save}
        submitDisabled={!name.trim()}
        submitHint={t.common.needName}
        onDelete={editing ? () => { setOpen(false); setConfirmDelete(editing) } : undefined}
      >
        <label>
          <span style={fieldLabel}>{t.tags.name}</span>
          <input type="text" value={name} maxLength={60} onChange={e => setName(e.target.value)} placeholder={t.tags.namePlaceholder} style={inputStyle} />
        </label>
        <label>
          <span style={fieldLabel}>{t.tags.budget}</span>
          <input type="text" inputMode="decimal" value={budget} onChange={e => setBudget(nextAmountInput(e.target.value, budget, decimalSeparator(locale)))} placeholder="0" style={inputStyle} />
        </label>
      </CompactModal>

      <ConfirmDialog
        open={!!confirmDelete}
        message={t.tags.deleteTitle}
        detail={t.tags.deleteMessage}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={async () => {
          const tag = confirmDelete
          setConfirmDelete(null)
          if (!tag) return
          try { await deleteTag(tag.id); feedback.saved() } catch (err) { feedback.failed(err) }
        }}
      />
    </section>
  )
}
