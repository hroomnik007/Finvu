import { useEffect } from 'react'

/** Closes a floating, non-modal detail on a press outside `inside` or on Esc. */
export function useDismiss(inside: string | null, onDismiss: () => void) {
  useEffect(() => {
    if (!inside) return
    const away = (e: PointerEvent) => { if (!(e.target as Element).closest?.(inside)) onDismiss() }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onDismiss() }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  }, [inside, onDismiss])
}
