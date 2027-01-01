import { expect, test } from '@playwright/test'
import { login, unique } from './helpers'

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

const scroller = `[...document.querySelectorAll('main *')].find(e => e.scrollHeight > e.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(e).overflowY))`

test('scrolling swaps the header for one line, and Back returns to the same place', async ({ page }) => {
  // A low window: the seeded list is short
  await page.setViewportSize({ width: 390, height: 480 })
  await login(page)
  await page.evaluate("location.hash = 'variable-expenses'")
  await expect(page.getByText(/Variabilné výdavky/).first()).toBeVisible()
  await expect(page.locator('.page-bar')).not.toHaveClass(/is-shown/)
  await expect(async () => {
    await page.evaluate(`${scroller}.scrollTop = 260`)
    expect(await page.evaluate(`${scroller}.scrollTop`)).toBe(260)
  }).toPass()
  await expect(page.locator('.page-bar')).toHaveClass(/is-shown/)
  await expect(page.locator('.page-bar')).toContainText('€')

  await page.evaluate("location.hash = 'income'")
  await expect(page.getByRole('heading', { name: 'Príjmy' })).toBeVisible()
  await page.goBack()
  await expect(page.getByText(/Variabilné výdavky/).first()).toBeAttached()
  await expect.poll(() => page.evaluate(`${scroller}.scrollTop`)).toBe(260)
})

test('a reload opens with the stored data while the session is still being checked', async ({ page }) => {
  await login(page)
  await expect(page.locator('main').getByText('Celkový zostatok').first()).toBeVisible()
  // The snapshot is written about a second after the last answer
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(1500)

  let answer = () => {}
  const checked = new Promise<void>(resolve => { answer = resolve })
  await page.route('**/api/auth/refresh', async route => { await checked; await route.continue() })
  const early: string[] = []
  page.on('request', r => { if (/:3001\/api\/(?!auth\/refresh)/.test(r.url()) && r.method() !== 'OPTIONS') early.push(r.url()) })
  await page.reload()
  await expect(page.locator('main').getByText('Celkový zostatok').first()).toBeVisible()
  await expect(page.locator('.updating-note')).toBeVisible()
  expect(early).toEqual([])
  answer()
  await expect(page.locator('.updating-note')).toHaveCount(0)
})

test('a save the server refuses gives the typed expense back', async ({ page }) => {
  await login(page)
  await page.evaluate("location.hash = 'variable-expenses'")
  await expect(page.getByText(/Variabilné výdavky/).first()).toBeVisible()
  await page.route('**/api/transactions', route => route.request().method() === 'POST'
    ? route.fulfill({ status: 500, json: { error: 'x' }, headers: { 'access-control-allow-origin': 'http://localhost:5173', 'access-control-allow-credentials': 'true' } })
    : route.continue())
  await page.getByRole('navigation').last().getByRole('button', { name: 'Pridať' }).click()
  const form = page.getByRole('dialog')
  await form.getByRole('button', { name: '7', exact: true }).click()
  await form.getByPlaceholder(/napr\. Lidl/).fill('E2E späť')
  await form.getByRole('button', { name: 'Potraviny', exact: true }).click()
  await form.getByRole('button', { name: 'Uložiť', exact: true }).click()
  await expect(page.getByRole('status').getByText(/Nepodarilo sa uložiť/)).toBeVisible()
  await expect(form.getByPlaceholder(/napr\. Lidl/)).toHaveValue('E2E späť')
  await expect(page.locator('.dense-row', { hasText: 'E2E späť' })).toHaveCount(0)
})

test('a new fixed payment shows before the server answers; a taken name waits and keeps the form', async ({ page }) => {
  const name = unique('E2E fix')
  await login(page)
  await page.evaluate("location.hash = 'fixed-expenses'")
  await expect(page.getByText(/Fixné výdavky/).first()).toBeVisible()
  await page.waitForLoadState('networkidle')
  let answer = () => {}
  const held = new Promise<void>(resolve => { answer = resolve })
  await page.route('**/api/transactions', async route => { if (route.request().method() === 'POST') await held; await route.continue() })

  const form = page.getByRole('dialog')
  const add = async () => {
    await page.getByRole('navigation').last().getByRole('button', { name: 'Pridať' }).click()
    await form.getByRole('button', { name: '7', exact: true }).click()
    await form.locator('input:not([readonly])').first().fill(name)
    await form.getByRole('button', { name: /Uložiť|Pridať/ }).last().click()
  }
  await add()
  await expect(form).toHaveCount(0)
  const row = page.locator('.dense-row', { hasText: name })
  await expect(row).toHaveCount(1)
  answer()
  await page.waitForLoadState('networkidle')
  await expect(row).toHaveCount(1)

  await add()
  await expect(page.getByRole('status').getByText(/s týmto názvom už existuje/)).toBeVisible()
  await expect(form.locator('input:not([readonly])').first()).toHaveValue(name)
  await expect(row).toHaveCount(1)
})

test('a recurring income shows at once and comes back whole when the save fails', async ({ page }) => {
  const name = unique('E2E mzda')
  await login(page)
  await page.evaluate("location.hash = 'income'")
  // The title is there before the page itself listens to "+": wait for its card
  await expect(page.getByText(/^Príjmy · \S+ \d{4}/)).toBeVisible()
  let answer = () => {}
  const held = new Promise<void>(resolve => { answer = resolve })
  await page.route('**/api/transactions', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    await held
    return route.fulfill({ status: 500, json: { error: 'x' }, headers: { 'access-control-allow-origin': 'http://localhost:5173', 'access-control-allow-credentials': 'true' } })
  })
  await page.getByRole('navigation').last().getByRole('button', { name: 'Pridať' }).click()
  const form = page.getByRole('dialog')
  await form.getByRole('button', { name: '7', exact: true }).click()
  await form.locator('input:not([readonly])').first().fill(name)
  const recurring = form.locator('button[aria-pressed]', { hasText: /Opak/ })
  await recurring.click()
  await form.getByRole('button', { name: /Uložiť|Pridať/ }).last().click()
  await expect(form).toHaveCount(0)
  const row = page.locator('.dense-row', { hasText: name })
  await expect(row).toHaveCount(1)
  answer()
  await expect(form.locator('input:not([readonly])').first()).toHaveValue(name)
  await expect(recurring).toHaveAttribute('aria-pressed', 'true')
  await expect(row).toHaveCount(0)
})

// The bar answers each tap at once, the page follows: no tap may get lost on the way
test('two quick taps on the month arrow move two months', async ({ page }) => {
  await login(page)
  const month = page.getByRole('button', { name: /^Vybrať mesiac/ }).locator('visible=true').first()
  const twice = (name: string) => page.evaluate(`{
    const b = [...document.querySelectorAll('button[aria-label="${name}"]')].find(e => e.getClientRects().length)
    b.click(); setTimeout(() => b.click(), 20)
  }`)
  const start = await month.innerText()
  await twice('Nasledujúci mesiac')
  // Two single steps back have to lead to the start, one is not enough
  const back = page.getByRole('button', { name: 'Predchádzajúci mesiac' }).locator('visible=true').first()
  await expect(month).not.toHaveText(start)
  await page.waitForTimeout(500)
  await back.click()
  await page.waitForTimeout(500)
  await expect(month).not.toHaveText(start)
  await back.click()
  await expect(month).toHaveText(start)
})

test('a closed dialog slides away and leaves the page usable', async ({ page }) => {
  await login(page)
  const add = page.getByRole('button', { name: 'Pridať záznam', exact: true }).locator('visible=true').first()
  for (let i = 0; i < 2; i++) {
    await add.click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.locator('.dlg-overlay')).toHaveCount(0)
  }
  await expect(page.locator('main')).not.toHaveAttribute('inert')
})

// Closing a card at the very end of the page: the card, the page and the tapped row move
// together. A single jump (the browser cutting the scroll short) is what the owner saw.
test('closing a card at the end of the page does not jump', async ({ page }) => {
  await login(page)
  const row = page.getByRole('button', { name: 'Ako to vychádza' }).locator('visible=true')
  await row.click()
  await expect(row).toHaveAttribute('aria-expanded', 'true')
  await page.waitForTimeout(500)
  const steps = await page.evaluate(`(async () => {
    const row = [...document.querySelectorAll('main button[aria-expanded=true]')].find(e => e.textContent.includes('Ako to vychádza'))
    const scroller = ${scroller}
    // Nothing under the card: closing it leaves the page less to scroll than it is scrolled
    for (let el = row.closest('.glass-card'); el !== scroller; el = el.parentElement) for (let n = el.nextElementSibling; n; n = n.nextElementSibling) n.style.display = 'none'
    scroller.scrollTop = 1e6
    await new Promise(r => setTimeout(r, 300))
    const card = row.closest('.glass-card')
    const at = []
    const look = () => at.push([row.getBoundingClientRect().top, card.getBoundingClientRect().bottom])
    look(); row.click()
    const start = performance.now()
    await new Promise(done => { const f = () => { look(); performance.now() - start < 500 ? requestAnimationFrame(f) : done() }; requestAnimationFrame(f) })
    const biggest = i => Math.max(...at.slice(1).map((x, k) => Math.abs(x[i] - at[k][i])))
    const way = i => Math.max(...at.map(x => x[i])) - Math.min(...at.map(x => x[i]))
    return { row: [biggest(0), way(0)], card: [biggest(1), way(1)], frames: at.length }
  })()`) as { row: [number, number]; card: [number, number]; frames: number }
  // One frame never covers most of the way (a jump covers all of it)
  for (const [biggest, way] of [steps.row, steps.card]) expect(biggest).toBeLessThan(Math.max(12, way * 0.7))
  expect(Math.max(steps.row[1], steps.card[1])).toBeGreaterThan(40)
})
