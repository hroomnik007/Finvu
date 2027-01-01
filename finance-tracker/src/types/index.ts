// ── Local frontend types (mapped from API) ──────────────────────────────────

export interface Category {
  id?: string
  name: string
  color: string
  icon: string
  budgetLimit?: number
  autoLimit?: boolean
  /** Added to the fixed-expense total when autoLimit is on. */
  limitReserve?: number
  hasFixedExpenses?: boolean
  /** Same-named category of every sharing household member with one common limit. */
  shared?: boolean
  /** Shared only: active fixed expenses of all sharing household members added up. */
  sharedFixedTotal?: number
  /** Shared only: the household's common reserve for variable spending. */
  sharedReserve?: number
  type: 'income' | 'expense'
}

export interface Income {
  id?: string
  amount: number
  label: string
  date: string
  recurring: boolean
  /** Transfer between household members: moves the balance, counts in no total (A5). */
  transfer?: boolean
  endedOn?: string | null
  created_by?: string | null
  /** Set while the row is only in the offline queue (not yet on the server). */
  pending?: 'sending' | 'pending' | 'failed'
}

export interface FixedExpense {
  id?: string
  label: string
  amount: number
  dayOfMonth: number
  categoryId?: string | null
  note: string
  /** User who owns the row — lets the family view tell members' bills apart. */
  ownerId?: string
  // Display data of the row's category — lets the family view group by name,
  // since categories are per user and another member's ids don't match ours.
  categoryName?: string | null
  categoryColor?: string | null
  categoryIcon?: string | null
  /** First day of the first month the item no longer applies (null/absent = running). */
  endedOn?: string | null
  /** Charged every `period` months (absent / 1 = monthly, 3 = quarterly, 12 = yearly). */
  period?: 1 | 3 | 12
  /** For a quarterly / yearly item: a month (1–12) it is charged in. */
  anchorMonth?: number
  /** Price history of the item, oldest first (`from` = YYYY-MM). */
  history?: { from: string; amount: number }[]
  /** Set while the row is only in the offline queue (not yet on the server). */
  pending?: 'sending' | 'pending' | 'failed'
}

/** A label across categories for a trip or a project, optionally with a budget (N7). */
export interface Tag {
  id: string
  name: string
  color: string | null
  budget: number | null
  /** Expenses under the tag, all time. */
  spent: number
  count: number
}

export interface VariableExpense {
  id?: string
  amount: number
  categoryId: string
  note: string
  date: string
  created_by?: string | null
  categoryName?: string | null
  categoryColor?: string | null
  categoryIcon?: string | null
  /** Trip / project tag (N7). */
  tagId?: string | null
  tagName?: string | null
  /** Rows of one split payment share this id (N6). */
  splitGroup?: string | null
  /** Transfer between household members: moves the balance, counts in no total (A5). */
  transfer?: boolean
  /** Set while the row is only in the offline queue (not yet on the server). */
  pending?: 'sending' | 'pending' | 'failed'
}

export interface AppSetting {
  key: string
  value: string | number | boolean
}

export interface AppSettings {
  currency: string
  language: string
  dateFormat: string
  firstDayOfWeek: string
  firstDayOfMonth?: number
  defaultPage?: string
  currencyFormat?: string
}

export const DEFAULT_SETTINGS: AppSettings = {
  currency: 'EUR',
  language: '',
  dateFormat: 'DD.MM.YYYY',
  firstDayOfWeek: 'monday',
  firstDayOfMonth: 1,
  defaultPage: 'dashboard',
  currencyFormat: 'sk',
}

export interface BudgetStatus {
  categoryId: string
  categoryName: string
  categoryIcon: string
  categoryColor: string
  spent: number
  limit: number
  percentage: number
  isWarning: boolean
  isOver: boolean
}

// ── API types (raw backend responses) ───────────────────────────────────────

export interface AuthUser {
  id: string
  email: string
  name: string
  avatarUrl?: string | null
  role?: string
  weeklyEmailEnabled?: boolean
  monthlyEmailEnabled?: boolean
  monthlyEmailScope?: 'personal' | 'family'
  monthlyEmailHour?: number
  onboardingComplete?: boolean
  currentStreak?: number
  longestStreak?: number
  badges?: string[]
  createdAt?: string
  defaultPage?: string
  currencyFormat?: string
  theme?: string
  household_id?: number | null
  household_enabled?: boolean
  savings_enabled?: boolean
  tracking_start_date?: string | null
  /** What was in the account when tracking began; part of the total balance. */
  opening_balance?: number
  onboarding_banner_dismissed?: boolean
  has_pin?: boolean
  /** Digits of the current PIN (older ones have 4, see utils/pin.ts); null without a PIN */
  pin_length?: number | null
  has_password?: boolean
  has_google?: boolean
  language?: string | null
  phone?: string | null
  country?: string | null
  auto_lock_minutes?: number | null
  household?: {
    id: number
    name: string
    invite_code: string
  } | null
}

export interface ApiCategory {
  id: string
  userId: string
  name: string
  type: 'income' | 'expense'
  color: string | null
  icon: string | null
  isDefault: boolean
  createdAt: string
  budgetLimit?: number | null
  autoLimit?: boolean
  limitReserve?: number
  hasFixedExpenses?: boolean
  shared?: boolean
  sharedFixedTotal?: number
  sharedReserve?: number
}

export interface ApiTransaction {
  id: string
  userId: string
  categoryId: string | null
  type: 'income' | 'expense'
  amount: number
  description: string | null
  date: string
  isFixed: boolean
  createdAt: string
  updatedAt: string
  categoryName: string | null
  categoryColor: string | null
  categoryIcon: string | null
  created_by?: string | null
  household_id?: number | null
  tagId?: string | null
  tagName?: string | null
  splitGroup?: string | null
  isTransfer?: boolean
  /** Recurring rows: first day of the first month the series no longer applies. */
  endedOn?: string | null
}

export interface Deposit {
  id: string
  amount: number
  date: string
  /** Who deposited (a shared goal shows it) */
  userId?: string
}

/** Shared savings goal (N4): the people in it */
export interface GoalPerson { userId: string; name: string; avatarUrl: string | null }
export interface GoalMember extends GoalPerson { status: 'pending' | 'accepted' }
export interface GoalSharing {
  /** The caller's role: the owner edits, a member only deposits */
  role: 'owner' | 'member'
  /** Present only once someone was invited */
  owner?: GoalPerson
  members?: GoalMember[]
  contributions?: { userId: string; amount: number }[]
}

export interface ApiSavingsGoal {
  id: string
  userId: string
  name: string
  targetAmount: number
  savedAmount: number
  deadline: string | null
  icon: string | null
  color: string | null
  note: string | null
  paused: boolean
  /** Missing from a backend older than the archive */
  archivedAt?: string | null
  createdAt: string
  updatedAt: string
  role?: 'owner' | 'member'
  owner?: GoalPerson
  members?: GoalMember[]
  contributions?: { userId: string; amount: number }[]
}

export interface SavingsGoal {
  id?: string
  name: string
  targetAmount: number
  savedAmount: number
  deadline?: string | null
  icon?: string
  color?: string
  note?: string
  paused?: boolean
  archived?: boolean
  sharing?: GoalSharing
}

export interface UserSession {
  id: string
  userId: string
  deviceName: string | null
  browser: string | null
  ip: string | null
  location: string | null
  lastActive: string
  createdAt: string
}

export interface ApiSummary {
  totalIncome: number
  totalExpenses: number
  balance: number
  byCategory: Array<{
    categoryId: string | null
    name: string
    color: string
    type: 'income' | 'expense'
    total: number
    percentage: number
  }>
}
