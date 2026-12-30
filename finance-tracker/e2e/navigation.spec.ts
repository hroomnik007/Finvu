import { expect, test } from '@playwright/test'
import { login, openFromMenu } from './helpers'

// Every page opens and renders without an uncaught error
test('all main pages open without a crash', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await login(page)

  const pages: [string[], RegExp][] = [
    [['Príjmy'], /Príjmy/],
    [['Výdavky', 'Variabilné'], /Variabilné výdavky/],
    [['Fixné'], /Fixné/],
    [['Kategórie'], /Kategórie/],
    [['Hľadať'], /Hľadať/],
    [['Ročný prehľad'], /Rok \d{4}/],
    [['Nastavenia'], /Vzhľad/],
    [['Prehľad'], /Celkový zostatok/],
  ]
  for (const [path, marker] of pages) {
    await openFromMenu(page, ...path)
    await expect(page.locator('main').getByText(marker).locator('visible=true').first()).toBeVisible()
  }

  // Month close is reached from the overview strip in the first week; open it directly
  await page.evaluate("location.hash = 'month-close'")
  await expect(page.locator('main').getByText(/Uzávierka|Uzavri/).locator('visible=true').first()).toBeVisible()

  expect(errors).toEqual([])
})

// Usporiadať Prehľad: a hidden card stays hidden after a reload and can come back
test('overview cards can be hidden, moved and brought back', async ({ page }) => {
  await login(page)
  const card = page.getByRole('heading', { name: 'Nadchádzajúce platby' }).locator('visible=true')
  await expect(card).toBeVisible()
  const open = page.getByRole('button', { name: 'Usporiadať Prehľad' }).locator('visible=true')
  await open.click()
  await page.getByRole('switch', { name: 'Zobraziť: Nadchádzajúce platby' }).click()
  await page.getByRole('button', { name: 'Nižšie: Zostatok' }).click()
  await page.getByRole('button', { name: 'Hotovo' }).click()
  await expect(card).toHaveCount(0)

  await page.reload()
  await open.click()
  await expect(card).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Vyššie: Zostatok' })).toBeEnabled()
  await page.getByRole('switch', { name: 'Zobraziť: Nadchádzajúce platby' }).click()
  await expect(card).toBeVisible()
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('the bottom navigation switches pages', async ({ page }) => {
    await login(page)
    const nav = page.getByRole('navigation').last()
    await nav.getByRole('button', { name: 'Výdavky' }).click()
    await expect(page.getByText(/Variabilné výdavky/).locator('visible=true').first()).toBeVisible()
    await nav.getByRole('button', { name: 'Príjmy' }).click()
    await expect(page).toHaveURL(/#income/)
  })

  // Only the page body scrolls: a taller document pushed the top bar under the status bar
  test('the yearly overview never scrolls the document itself', async ({ page }) => {
    await login(page)
    await page.evaluate("location.hash = 'annual'")
    await expect(page.locator('main').getByText(/Rok \d{4}/).first()).toBeVisible()
    await expect(page.locator('main table').first()).toBeAttached()
    expect(await page.evaluate('document.documentElement.scrollHeight - window.innerHeight')).toBeLessThanOrEqual(0)
  })
})
