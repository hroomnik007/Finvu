import { useRef } from 'react'
import type { PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent } from 'react'

/**
 * Touch long press (500 ms without moving): fires `onLongPress` and swallows
 * the click that follows the release, so the row does not also open. Mouse
 * input is ignored (the desktop has its own buttons). Without a callback the
 * handlers are empty.
 */
export function useLongPress(onLongPress?: () => void, ms = 500) {
  const timer = useRef<number | null>(null)
  const origin = useRef<{ x: number; y: number } | null>(null)
  const fired = useRef(false)
  const clear = () => {
    if (timer.current !== null) { window.clearTimeout(timer.current); timer.current = null }
    origin.current = null
  }
  const handlers = onLongPress ? {
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.pointerType === 'mouse') return
      clear()
      fired.current = false
      origin.current = { x: e.clientX, y: e.clientY }
      timer.current = window.setTimeout(() => {
        timer.current = null
        fired.current = true
        navigator.vibrate?.(10)
        onLongPress()
      }, ms)
    },
    // A finger that moves is scrolling or swiping, not pressing
    onPointerMove: (e: ReactPointerEvent) => {
      if (origin.current && Math.hypot(e.clientX - origin.current.x, e.clientY - origin.current.y) > 8) clear()
    },
    onPointerUp: clear,
    onPointerCancel: clear,
    onPointerLeave: clear,
    onContextMenu: (e: ReactMouseEvent) => { if (fired.current) e.preventDefault() },
  } : {}
  const consumeClick = () => {
    if (!fired.current) return false
    fired.current = false
    return true
  }
  return { handlers, consumeClick }
}
