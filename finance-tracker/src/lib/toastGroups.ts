import type { Toast } from './toastStore'

export interface ToastCard { main: Toast; lines: Toast[]; achievements: Toast[] }

/**
 * One card instead of a pile: messages with nothing to press and unlocked
 * achievements become extra lines of the newest card. An error and every
 * message with its own button ("Späť") keep a card, so no button is lost.
 */
export function groupToasts(toasts: readonly Toast[]): ToastCard[] {
  const achievements = toasts.filter(t => t.variant === 'achievement')
  const rest = toasts.filter(t => t.variant !== 'achievement')
  const own = rest.filter(t => t.action || t.variant === 'error')
  const quiet = rest.filter(t => !own.includes(t))
  const host = [...own].reverse().find(t => t.variant !== 'error')
  const cards: ToastCard[] = own.map(main => ({ main, lines: [], achievements: [] }))
  const target = cards.find(c => c.main === host)
  if (target) return cards.map(c => c === target ? { ...c, lines: quiet, achievements } : c)
  // "Uložené" leads, what was said along the way goes under it
  const main = [...quiet].reverse().find(t => t.variant === 'success') ?? quiet[quiet.length - 1]
  if (main) return [...cards, { main, lines: quiet.filter(t => t !== main), achievements }]
  if (achievements.length > 0) return [...cards, { main: achievements[0], lines: [], achievements }]
  return cards
}
