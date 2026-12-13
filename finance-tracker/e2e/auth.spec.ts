import { expect, test } from '@playwright/test'
import { DEV_EMAIL, login, signedIn } from './helpers'

test('a wrong password keeps you on the sign-in screen with an error', async ({ page }) => {
  await page.goto('/')
  await page.locator('#login-email').fill(DEV_EMAIL)
  await page.locator('#login-password').fill('not-the-password')
  await page.getByRole('button', { name: /Prihlásiť/ }).click()
  await expect(page.getByRole('alert').or(page.getByText(/nesprávn/i)).first()).toBeVisible()
  await expect(page.locator('#login-password')).toBeVisible()
  await expect(signedIn(page)).toHaveCount(0)
})

test('signing in opens the overview, a reload keeps the session, logout ends it', async ({ page }) => {
  await login(page)
  await expect(page).toHaveURL(/#dashboard/)
  await page.reload()
  await expect(signedIn(page)).toBeVisible()

  await page.getByRole('button', { name: 'Profil' }).first().click()
  await page.getByRole('button', { name: /Odhlásiť/ }).first().click()
  // Confirmation dialog: its own "Odhlásiť sa" is the last such button on the page
  await expect(page.getByText('Odhlásiť sa?')).toBeVisible()
  await page.getByRole('button', { name: /Odhlásiť/ }).last().click()
  await expect(page.locator('#login-email')).toBeVisible()
})
