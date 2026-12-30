import { expect, test } from '@playwright/test'
import { login, openFromMenu, unique } from './helpers'

test('turn on savings, create a goal and put money into it', async ({ page }) => {
  const goal = unique('E2E Dovolenka')
  await login(page)

  // Savings is an opt-in module (Nastavenia → Financie)
  await openFromMenu(page, 'Nastavenia')
  await page.getByRole('button', { name: 'Financie', exact: true }).first().click()
  const toggle = page.getByRole('switch', { name: 'Sporenie' })
  if ((await toggle.getAttribute('aria-checked')) !== 'true') await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')

  await openFromMenu(page, 'Sporenie')
  await page.getByRole('button', { name: /Nový cieľ/ }).first().click()
  const form = page.getByRole('dialog')
  await form.getByPlaceholder(/napr\. Dovolenka/).fill(goal)
  await form.getByPlaceholder('1000', { exact: true }).fill('1000')
  await form.getByRole('button', { name: 'Vytvoriť cieľ' }).click()
  await expect(form).toBeHidden()

  // A deposit right in the list, taken back from the toast
  await page.getByRole('button', { name: `Vložiť do cieľa ${goal}` }).click()
  await page.getByRole('button', { name: `Vložiť 50 € do cieľa ${goal}` }).click()
  const row = page.getByRole('button', { name: new RegExp(goal) }).filter({ hasText: 'chýba' })
  await expect(row).toContainText('950,00 €')
  await page.getByRole('status').getByRole('button', { name: 'Späť' }).first().click()
  await expect(row).toContainText('chýba 1 000,00 €')

  await page.getByText(goal, { exact: true }).locator('visible=true').first().click()
  const detail = page.getByRole('dialog')
  await expect(detail.getByText(goal)).toBeVisible()
  await detail.getByRole('button', { name: /^Vložiť/ }).first().click()
  await detail.getByRole('textbox', { name: /Suma vkladu/ }).fill('150')
  await detail.getByRole('button', { name: 'Uložiť', exact: true }).click()
  await expect(detail.getByText('150,00 €').first()).toBeVisible()
  await expect(detail.getByText(/15\s%.*zostáva 850,00\s€/)).toBeVisible()
  await expect(detail.getByText('+150,00 €')).toBeVisible()

  // Deleting the goal asks first and removes it from the list
  await detail.getByRole('button', { name: 'Zmazať', exact: true }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Zmazať' }).click()
  await expect(page.getByText(goal, { exact: true }).locator('visible=true')).toHaveCount(0)
})
