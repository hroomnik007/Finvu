import { expect, test } from '@playwright/test'
import { login } from './helpers'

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
