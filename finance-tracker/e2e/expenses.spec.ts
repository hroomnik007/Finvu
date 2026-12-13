import { expect, test } from '@playwright/test'
import { login, openFromSidebar, unique } from './helpers'

test('add a variable expense, see it in the list and the total, then delete it', async ({ page }) => {
  const name = unique('E2E Lidl')
  await login(page)
  await openFromSidebar(page, 'Výdavky', 'Variabilné')
  await expect(page.getByText('Variabilné výdavky').first()).toBeVisible()

  await page.getByRole('button', { name: 'Pridať', exact: true }).click()
  const form = page.getByRole('dialog')
  await expect(form.getByText('Pridať výdavok')).toBeVisible()
  await form.getByPlaceholder('0', { exact: true }).fill('12,34')
  await form.getByPlaceholder(/napr\. Lidl/).fill(name)
  await form.getByRole('button', { name: 'Potraviny', exact: true }).click()
  await form.getByRole('button', { name: /Uložiť výdavok/ }).click()
  await expect(form).toBeHidden()

  // Phone and desktop lists are both in the DOM; only one is shown
  const shown = (text: string) => page.getByText(text, { exact: true }).locator('visible=true')
  await expect(shown(name).first()).toBeVisible()
  await expect(shown('−12,34 €').first()).toBeVisible()

  // Delete from the row's own action (shown on hover): the row hides at once
  // and "Späť" brings it back within the undo window
  const deleteRow = async () => {
    const row = page.locator('div:visible')
      .filter({ has: shown(name) })
      .filter({ has: page.getByRole('button', { name: 'Zmazať' }) })
      .last()
    await row.hover()
    await row.getByRole('button', { name: 'Zmazať' }).click()
    await expect(shown(name)).toHaveCount(0)
  }
  await deleteRow()
  // (the save left its own "Uložené · Späť" toast too)
  await page.getByRole('status').locator('div').filter({ hasText: /^Zmazané/ }).getByRole('button', { name: 'Späť' }).first().click()
  await expect(shown(name).first()).toBeVisible()

  // Without undo the delete reaches the server: gone after a reload too
  await deleteRow()
  await page.waitForTimeout(5_500)
  await page.reload()
  await openFromSidebar(page, 'Variabilné')
  await expect(page.getByText('Kaufland', { exact: true }).locator('visible=true').first()).toBeVisible()
  await expect(shown(name)).toHaveCount(0)
})
