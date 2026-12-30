import type { Page } from '../App'

/** Pages in the order of the menus: a page further on slides in from the right. */
const ORDER: Page[] = ['dashboard', 'month-close', 'income', 'variable-expenses', 'fixed-expenses', 'categories', 'savings', 'annual', 'household', 'search', 'settings']

export function slideDirection(from: Page, to: Page): -1 | 0 | 1 {
  const d = ORDER.indexOf(to) - ORDER.indexOf(from)
  return d === 0 ? 0 : d > 0 ? 1 : -1
}
