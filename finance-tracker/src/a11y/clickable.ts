import type { KeyboardEvent } from 'react'

/**
 * Props that make a non-button element (a row, a card, a drop zone) work from
 * the keyboard and for screen readers: focusable, announced as a button (or the
 * given role), activated by Enter and Space. Prefer a real <button> where the
 * layout allows; use this where the element holds block content or other controls.
 * Keys pressed inside a nested control (a <select> in the row) are left alone.
 */
export function clickable(onActivate: () => void, role: 'button' | 'link' | 'checkbox' = 'button') {
  return {
    role,
    tabIndex: 0,
    onClick: onActivate,
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (e.target !== e.currentTarget) return
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        onActivate()
      }
    },
  }
}
