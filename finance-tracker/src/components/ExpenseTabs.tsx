import type { Page } from '../App'
import { useTranslation } from '../i18n'
import { useInstant } from '../hooks/useInstant'
import { EXPENSE_MENU_PAGES } from '../utils/bottomNav'

interface Props {
  current: Page
  onChange: (page: Page) => void
}

// Switch between the three expense pages (Variable · Fixed ·
// Categories): under the header on phones, next to the title on desktop (S1). The bottom "Výdavky" tab opens the first one directly.
export function ExpenseTabs({ current: page, onChange }: Props) {
  const [current, go] = useInstant(page, onChange)
  const { t } = useTranslation()
  const label: Record<string, string> = {
    'variable-expenses': t.nav.variable,
    'fixed-expenses': t.nav.fixed,
    categories: t.nav.categories,
  }
  return (
    <nav className="expense-tabs" aria-label={t.nav.expenses}>
      {EXPENSE_MENU_PAGES.map(page => {
        const on = current === page
        return (
          <button
            key={page}
            type="button"
            aria-current={on ? 'page' : undefined}
            className={on ? 'nav-pill is-active' : 'nav-pill'}
            onClick={() => { if (!on) go(page) }}
          >
            {label[page]}
          </button>
        )
      })}
    </nav>
  )
}
