import { DialogHeader } from './DialogHeader'
import { useModalA11y } from '../hooks/useModalA11y'

interface BottomSheetProps {
  open: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
}

export function BottomSheet({ open, onClose, title, children }: BottomSheetProps) {
  const { panelRef, titleId, dialogProps } = useModalA11y({ open, onClose })

  if (!open) return null

  return (
    <div className="dlg-overlay fade-in" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div
        ref={panelRef}
        {...dialogProps}
        className="dlg dlg-in"
      >
        <DialogHeader title={title} titleId={titleId} onClose={onClose} />

        {/* Body */}
        <div className="dlg-body">
          {children}
        </div>

      </div>
    </div>
  )
}
