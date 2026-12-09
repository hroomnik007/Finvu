import type { Page } from '../App'

export type BottomTabId = 'dashboard' | 'income' | 'expenses' | 'more'

export const EXPENSE_MENU_PAGES: Page[] = ['variable-expenses', 'fixed-expenses', 'categories']

/** Pages behind the "Viac" sheet, in display order, for the given feature flags. */
export function moreMenuPages(opts: { savingsEnabled: boolean; householdEnabled: boolean }): Page[] {
  return [
    ...(opts.householdEnabled ? ['household' as Page] : []),
    'search',
    ...(opts.savingsEnabled ? ['savings' as Page] : []),
    'annual',
    'settings',
  ]
}

/** Bottom tabs: Prehľad · Výdavky · (＋ between them) · Príjmy · Viac, always four. */
export const BOTTOM_TABS: BottomTabId[] = ['dashboard', 'expenses', 'income', 'more']

/** Which tab is highlighted for the current page. */
export function activeBottomTab(current: Page): BottomTabId {
  if (current === 'dashboard' || current === 'income') return current
  if (EXPENSE_MENU_PAGES.includes(current)) return 'expenses'
  return 'more' // household, search, savings, annual, settings
}
