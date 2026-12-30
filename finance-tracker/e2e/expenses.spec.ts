import { expect, test } from '@playwright/test'
import { login, openFromMenu, unique } from './helpers'

test('add a variable expense, see it in the list and the total, then delete it', async ({ page }) => {
  const name = unique('E2E Lidl')
  await login(page)
  await openFromMenu(page, 'Výdavky', 'Variabilné')
  await expect(page.getByText('Variabilné výdavky').first()).toBeVisible()

  await page.getByRole('button', { name: 'Pridať', exact: true }).click()
  const form = page.getByRole('dialog')
  await expect(form.getByText('Pridať výdavok')).toBeVisible()
  await form.getByPlaceholder('0', { exact: true }).fill('12,34')
  await form.getByPlaceholder(/napr\. Lidl/).fill(name)
  await form.getByRole('button', { name: 'Potraviny', exact: true }).click()
  await form.getByRole('button', { name: 'Uložiť', exact: true }).click()
  await expect(form).toBeHidden()

  // The same text can also sit in a hidden part of the page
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
  await openFromMenu(page, 'Variabilné')
  await expect(page.getByText('Kaufland', { exact: true }).locator('visible=true').first()).toBeVisible()
  await expect(shown(name)).toHaveCount(0)
})

test('several expenses in a row, a known name fills the category, search adds them up', async ({ page }) => {
  const name = unique('E2E Rad')
  await login(page)
  await openFromMenu(page, 'Výdavky', 'Variabilné')
  await page.getByRole('button', { name: 'Pridať', exact: true }).click()
  const form = page.getByRole('dialog')
  const amount = form.getByPlaceholder('0', { exact: true })
  const label = form.getByPlaceholder(/napr\. Lidl/)
  await amount.fill('10,10')
  await label.fill(name)
  await form.getByRole('button', { name: 'Potraviny', exact: true }).click()
  await form.getByRole('button', { name: 'Uložiť a pokračovať' }).click()

  // The form stays, empty, with what was saved; the name typed again brings its category
  await expect(form.getByRole('status').filter({ hasText: '10,10' })).toBeVisible()
  await expect(amount).toHaveValue('')
  await expect(amount).toBeFocused()
  await amount.fill('20,20')
  await label.pressSequentially(name.slice(0, -1))
  await form.getByRole('button', { name: `${name} Potraviny` }).click()
  await expect(label).toHaveValue(name)
  await form.getByRole('button', { name: 'Uložiť', exact: true }).click()
  await expect(form).toBeHidden()

  await openFromMenu(page, 'Hľadať')
  await page.getByRole('searchbox').fill(name)
  const main = page.locator('main')
  await expect(main.getByText('30,30 €', { exact: true })).toBeVisible()
  await expect(main.getByText(/2 transakcie.*priemer 15,15/)).toBeVisible()

  // A result opens for editing right there
  await main.getByRole('listitem').filter({ hasText: '20,20' }).click()
  await form.getByPlaceholder('0', { exact: true }).fill('1,20')
  await form.getByRole('button', { name: 'Uložiť zmeny' }).click()
  await expect(main.getByText('11,30 €', { exact: true })).toBeVisible()
})
