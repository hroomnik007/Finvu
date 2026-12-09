import type { FixedExpense } from '../types'
import { isEndedInMonth, occursInMonth } from '../hooks/useFixedExpenses'

export const APP_BADGE_PREF = 'app_badge_enabled'
export const APP_BADGE_PREF_EVENT = 'finvu:app-badge-pref'

/** Badging API exists (installed PWA on Android Chrome, desktop Chrome/Edge, iOS 16.4+). */
export function appBadgeSupported(): boolean {
  return typeof navigator !== 'undefined' && 'setAppBadge' in navigator
}

export function appBadgeEnabled(): boolean {
  try {
    const raw = localStorage.getItem(APP_BADGE_PREF)
    return raw === null ? true : JSON.parse(raw) === true
  } catch { return true }
}

export function setAppBadgeEnabled(on: boolean): void {
  try { localStorage.setItem(APP_BADGE_PREF, JSON.stringify(on)) } catch { /* private mode */ }
  window.dispatchEvent(new Event(APP_BADGE_PREF_EVENT))
}

/**
 * Fixed payments due today: running items charged this month whose due day
 * (clamped to the month's length, the 31st is the 30th in November) is today.
 */
export function dueTodayCount(items: FixedExpense[], today: Date): number {
  const y = today.getFullYear()
  const m = today.getMonth() + 1
  const ym = `${y}-${String(m).padStart(2, '0')}`
  const last = new Date(y, m, 0).getDate()
  return items.filter(e =>
    !e.pending &&
    occursInMonth(e, m) &&
    !isEndedInMonth(e.endedOn, ym) &&
    Math.min(e.dayOfMonth, last) === today.getDate(),
  ).length
}
