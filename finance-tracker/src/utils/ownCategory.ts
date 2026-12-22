import type { Category } from '../types'

const key = (n?: string | null) => (n ?? '').trim().toLowerCase()

type Look = Pick<Category, 'name' | 'icon' | 'color'>

/**
 * How a row's category looks to this user. Another member's row carries the id,
 * icon and colour of their own copy, so the user's category of the same name
 * wins: one shared category has one icon and one colour everywhere.
 */
export function ownCategory(
  categories: Category[],
  row: { categoryId?: string | null; categoryName?: string | null; categoryIcon?: string | null; categoryColor?: string | null },
  fallbackColor = '#6b7280',
): Look | null {
  const own = categories.find(c => !!c.id && c.id === row.categoryId)
    ?? (key(row.categoryName) ? categories.find(c => key(c.name) === key(row.categoryName)) : undefined)
  if (own) return own
  return row.categoryName ? { name: row.categoryName, icon: row.categoryIcon ?? '', color: row.categoryColor ?? fallbackColor } : null
}
