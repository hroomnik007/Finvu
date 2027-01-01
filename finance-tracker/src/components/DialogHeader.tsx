import { X } from 'lucide-react'
import { useTranslation } from '../i18n'

/**
 * Head of every dialog: optional icon, title, optional extra round button and
 * the one close button. Goes inside a `.dlg` panel in a `.dlg-overlay`
 * (index.css), with `titleId` from useModalA11y.
 */
export function DialogHeader({ title, titleId, onClose, closeDisabled, icon, action, danger }: {
  title: React.ReactNode
  titleId?: string
  /** Leave out for a dialog that can't be closed: no close button. */
  onClose?: () => void
  closeDisabled?: boolean
  icon?: React.ReactNode
  action?: React.ReactNode
  /** Red title of a destructive dialog. */
  danger?: boolean
}) {
  const { t } = useTranslation()
  return (
    <div className="dlg-head">
      {icon}
      <h2 id={titleId} tabIndex={-1} style={danger ? { color: 'var(--aurora-rose)' } : undefined}>{title}</h2>
      {action}
      {onClose && (
        <button type="button" className="dlg-round hit-44" onClick={onClose} disabled={closeDisabled} aria-label={t.common.close} title={t.common.close}>
          <X size={16} />
        </button>
      )}
    </div>
  )
}
