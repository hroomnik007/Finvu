import { expect, test } from '@playwright/test'
import { login, openFromSidebar } from './helpers'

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
    await openFromSidebar(page, ...path)
    await expect(page.locator('main').getByText(marker).locator('visible=true').first()).toBeVisible()
  }

  // Month close is reached from the overview strip in the first week; open it directly
  await page.evaluate("location.hash = 'month-close'")
  await expect(page.locator('main').getByText(/Uzávierka|Uzavri/).locator('visible=true').first()).toBeVisible()

  expect(errors).toEqual([])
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
})
