import { useRef, useState } from 'react'
import { DialogHeader } from './DialogHeader'
import { useModalA11y } from '../hooks/useModalA11y'

interface BottomSheetProps {
  open: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
}

export function BottomSheet({ open, onClose, title, children }: BottomSheetProps) {
  const [translateY, setTranslateY] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const startYRef = useRef(0)
  const currentYRef = useRef(0)
  const { panelRef, titleId, dialogProps } = useModalA11y({ open, onClose })

  // Reset drag offset when (re)opening — adjust state during render
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setTranslateY(0)
  }

  const handleTouchStart = (e: React.TouchEvent) => {
    startYRef.current = e.touches[0].clientY
    currentYRef.current = e.touches[0].clientY
    setIsDragging(true)
  }

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDragging) return
    const delta = e.touches[0].clientY - startYRef.current
    currentYRef.current = e.touches[0].clientY
    if (delta > 0) {
      setTranslateY(delta)
    }
  }

  const handleTouchEnd = () => {
    setIsDragging(false)
    const delta = currentYRef.current - startYRef.current
    if (delta > 80) {
      setTranslateY(window.innerHeight)
      setTimeout(() => {
        onClose()
        setTranslateY(0)
      }, 250)
    } else {
      setTranslateY(0)
    }
  }

  const [isMobile] = useState(() => window.innerWidth < 768)

  if (!open) return null

  return (
    <div className="dlg-overlay fade-in" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div
        ref={panelRef}
        {...dialogProps}
        className="dlg dlg-in"
        style={{
          transform: `translateY(${translateY}px)`,
          transition: isDragging ? 'none' : 'transform 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
          touchAction: 'none',
        }}
      >
        {/* Drag handle — mobile only, touch area */}
        {isMobile && (
          <div
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            style={{ padding: '0 0 12px', marginTop: -8, cursor: 'grab', flexShrink: 0 }}
          >
            <div style={{
              width: 36, height: 4,
              background: 'var(--border)',
              borderRadius: 2,
              margin: '0 auto',
            }} />
          </div>
        )}

        <div
          onTouchStart={isMobile ? handleTouchStart : undefined}
          onTouchMove={isMobile ? handleTouchMove : undefined}
          onTouchEnd={isMobile ? handleTouchEnd : undefined}
        >
          <DialogHeader title={title} titleId={titleId} onClose={onClose} />
        </div>

        {/* Body */}
        <div className="dlg-body">
          {children}
        </div>

      </div>
    </div>
  )
}
