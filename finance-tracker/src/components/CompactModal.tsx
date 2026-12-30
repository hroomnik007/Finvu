import { useCallback, useState } from 'react'
import { AmountPadSlot } from './amountPadSlot'
import { Check, FileUp, Loader2, Trash2 } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useTranslation } from '../i18n'
import { useSubmitGuard } from '../hooks/useSubmitGuard'
import { DialogHeader } from './DialogHeader'
import { useModalA11y } from '../hooks/useModalA11y'

interface CompactModalProps {
  open: boolean
  onClose: () => void
  icon: LucideIcon
  iconColor: string
  iconBg: string
  title: string
  /** May return a promise: while it is pending the save button shows a
   * spinner, is disabled and further submits are ignored. */
  onSubmit: () => void | Promise<unknown>
  submitDisabled?: boolean
  /** Shown next to the save button while it is disabled: what is still missing */
  submitHint?: string
  /** Extra busy flag for saves the parent tracks itself. */
  submitting?: boolean
  onImportCsv?: () => void
  children: React.ReactNode
  maxWidth?: number
  /** Focus the first amount field when the modal opens (add forms). */
  autoFocusAmount?: boolean
  /** Shows a visible "Zmazať" button next to save (edit forms). */
  onDelete?: () => void
  /** Text of that button when it does not delete, e.g. "Zrušiť dátum". */
  deleteLabel?: string
  /** Text of the save button, e.g. "Uložiť výdavok" (default: "Uložiť"). */
  submitLabel?: string
  /** A second, quieter save on the left that keeps the form open for another item. */
  onSubmitMore?: () => void | Promise<unknown>
  submitMoreLabel?: string
}

export function CompactModal({
  open, onClose, icon: Icon, iconColor, iconBg, title,
  onSubmit, submitDisabled, submitHint, submitting, onImportCsv, children, maxWidth = 420, autoFocusAmount, onDelete, deleteLabel, submitLabel, onSubmitMore, submitMoreLabel,
}: CompactModalProps) {
  const { t } = useTranslation()
  const [padSlot, setPadSlot] = useState<HTMLDivElement | null>(null)
  const guard = useSubmitGuard()
  const busy = guard.pending || !!submitting
  const disabled = !!submitDisabled || busy
  const submitWith = (run: () => void | Promise<unknown>) => { if (!disabled) void guard.run(run) }
  const handleSubmit = () => submitWith(onSubmit)
  // Closing mid-save would hide an error toast's form; wait for the result.
  const requestClose = useCallback(() => { if (!busy) onClose() }, [busy, onClose])
  // Focus trap, Esc, focus return, inert page and scroll lock. Add forms
  // focus the amount; edit forms focus the title so no keyboard pops up.
  const { panelRef, titleId, dialogProps } = useModalA11y({
    open, onClose: requestClose, initialFocus: autoFocusAmount ? 'field' : 'heading',
  })

  // Enter in a single-line field saves (same guard as the button: ignored while
  // disabled or a save is pending). Not in textareas, on buttons or mid-IME.
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    const el = e.target as HTMLElement
    if (el.tagName !== 'INPUT' && el.tagName !== 'SELECT') return
    const type = (el as HTMLInputElement).type
    if (type === 'checkbox' || type === 'radio' || type === 'button' || type === 'submit') return
    e.preventDefault()
    handleSubmit()
  }

  if (!open) return null

  return (
    <div className="dlg-overlay fade-in" onClick={e => { if (e.target === e.currentTarget) requestClose() }}>
      <div
        className="dlg dlg-in"
        ref={panelRef}
        {...dialogProps}
        onKeyDown={onKeyDown}
        style={{ maxWidth }}
        onClick={e => e.stopPropagation()}
      >
        <DialogHeader
          title={title} titleId={titleId} onClose={requestClose} closeDisabled={busy}
          icon={(
            <div style={{ width: 34, height: 34, borderRadius: 11, background: iconBg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Icon size={17} color={iconColor} strokeWidth={2.2} />
            </div>
          )}
          action={onImportCsv && (
            <button type="button" className="dlg-round hit-44" onClick={onImportCsv} aria-label={t.settings.importStatement} title={t.settings.importStatement}>
              <FileUp size={15} />
            </button>
          )}
        />

        <AmountPadSlot.Provider value={padSlot}>
          <div className="dlg-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {children}
          </div>
        </AmountPadSlot.Provider>
        {/* An amount field's number pad (AmountEntry) lands here, above save. Pad
            and save stay in place, only the fields above them scroll. */}
        <div ref={setPadSlot} style={{ flexShrink: 0 }} />

        <div className="dlg-foot" style={{ justifyContent: onDelete || onSubmitMore ? 'space-between' : 'flex-end', flexWrap: onSubmitMore ? 'wrap' : undefined }}>
          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              disabled={busy}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 7, minHeight: 44, padding: '0 14px',
                borderRadius: 14, background: deleteLabel ? 'var(--aurora-glass)' : 'rgba(251,113,133,.10)', border: `1px solid ${deleteLabel ? 'transparent' : 'rgba(251,113,133,.35)'}`,
                color: deleteLabel ? 'var(--aurora-lo)' : 'var(--aurora-rose, #FB7185)', fontFamily: "'Manrope', sans-serif", fontSize: 14, fontWeight: 700,
                cursor: busy ? 'not-allowed' : 'pointer', opacity: busy ? 0.6 : 1,
              }}
            >
              {!deleteLabel && <Trash2 size={15} strokeWidth={2.2} aria-hidden />}
              {deleteLabel ?? t.common.delete}
            </button>
          )}
          {submitDisabled && !busy && submitHint && (
            <span style={{ marginLeft: 'auto', fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', textAlign: 'right' }}>{submitHint}</span>
          )}
          {/* Until the form is complete the hint has this place: no extra row above the buttons */}
          {onSubmitMore && !(submitDisabled && !busy && submitHint) && (
            <button type="button" className="soft-pill dlg-more" onClick={() => submitWith(onSubmitMore)} disabled={disabled}>{submitMoreLabel}</button>
          )}
          <button
            type="button"
            onClick={handleSubmit}
            disabled={disabled}
            aria-busy={busy}
            // A labelled button says what happens; the bare ✓ circle did not.
            // Same accent as every primary button (Nastavenia → Vzhľad), whatever the form
            style={{
              minHeight: 44, padding: '0 18px', borderRadius: 14, gap: 8,
              background: 'var(--aurora-fill)',
              border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--aurora-on-fill)', fontFamily: "'Manrope', sans-serif", fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap',
              boxShadow: disabled ? 'none' : '0 8px 22px color-mix(in srgb, var(--aurora-violet) 40%, transparent)',
              cursor: busy ? 'progress' : disabled ? 'not-allowed' : 'pointer',
              opacity: submitDisabled && !busy ? 0.5 : busy ? 0.8 : 1,
              transition: 'all 0.2s',
              flexShrink: 0,
            }}
          >
            {busy
              ? <Loader2 size={16} color="var(--aurora-on-fill)" strokeWidth={2.4} className="animate-spin" aria-hidden />
              : <Check size={16} color="var(--aurora-on-fill)" strokeWidth={2.4} aria-hidden />}
            {busy ? t.common.saving : (submitLabel ?? t.common.save)}
          </button>
        </div>
      </div>
    </div>
  )
}
