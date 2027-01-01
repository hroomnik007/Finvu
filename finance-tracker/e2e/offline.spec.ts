import { expect, test } from '@playwright/test'
import { login } from './helpers'

test('without a connection the overview shows the saved figures, not an error', async ({ page }) => {
  await login(page)
  const figures = page.locator('.balance-cells').locator('visible=true').first()
  await expect(figures).toBeVisible()
  const before = await figures.innerText()
  // Saved to the device a second after the last answer (lib/queryPersist.ts)
  await page.waitForTimeout(2000)

  // Later than the cache counts as fresh, so the start asks the server and fails
  await page.clock.setFixedTime(new Date(Date.now() + 10 * 60 * 1000))
  const failed = page.waitForEvent('requestfailed', r => r.url().includes('/api/transactions'))
  await page.route('http://localhost:3001/**', r => r.abort())
  await page.reload()
  await failed

  await expect(page.locator('.offline-banner').locator('visible=true').first()).toBeVisible()
  await expect(figures).toHaveText(before, { useInnerText: true })
  await expect(page.getByText('Nepodarilo sa načítať údaje')).toHaveCount(0)
})
