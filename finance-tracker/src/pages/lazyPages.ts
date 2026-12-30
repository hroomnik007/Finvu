import type { Page } from '../App'
import { preloadable } from '../utils/preloadable'

// Pages are split off so the entry chunk stays small (recharts, xlsx and
// admin code load on demand); workbox precaches the chunks for offline use.
export const Dashboard = preloadable(() => import('./Dashboard').then(m => m.Dashboard))
export const IncomePage = preloadable(() => import('./Income').then(m => m.IncomePage))
export const VariableExpensesPage = preloadable(() => import('./VariableExpenses').then(m => m.VariableExpensesPage))
export const FixedExpensesPage = preloadable(() => import('./FixedExpenses').then(m => m.FixedExpensesPage))
export const CategoriesPage = preloadable(() => import('./Categories').then(m => m.CategoriesPage))
export const AnnualPage = preloadable(() => import('./Annual').then(m => m.AnnualPage))
export const MonthClosePage = preloadable(() => import('./MonthClose').then(m => m.MonthClosePage))
export const SearchPage = preloadable(() => import('./Search').then(m => m.SearchPage))
export const SettingsPage = preloadable(() => import('./Settings').then(m => m.SettingsPage))
export const HouseholdPage = preloadable(() => import('./Household').then(m => m.HouseholdPage))
export const SavingsPage = preloadable(() => import('./Savings').then(m => m.SavingsPage))

const BY_PAGE: Record<Page, () => Promise<unknown>> = {
  dashboard: Dashboard.preload,
  income: IncomePage.preload,
  'variable-expenses': VariableExpensesPage.preload,
  'fixed-expenses': FixedExpensesPage.preload,
  categories: CategoriesPage.preload,
  savings: SavingsPage.preload,
  annual: AnnualPage.preload,
  household: HouseholdPage.preload,
  search: SearchPage.preload,
  settings: SettingsPage.preload,
  'month-close': MonthClosePage.preload,
}

/** Every page's code, in the order people tend to open them. */
export const pagePreloads = Object.values(BY_PAGE)

/** The code of the page the app starts on. */
export const preloadPage = (page: string): Promise<unknown> => (BY_PAGE[page as Page] ?? BY_PAGE.dashboard)()
