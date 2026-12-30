import { expect, type Page } from '@playwright/test'

// Seeded by backend `npm run db:seed-dev-user` (local databases only)
export const DEV_EMAIL = 'dev@finvu.local'
export const DEV_PASSWORD = 'DevPass123!'

export async function login(page: Page) {
  await page.goto('/')
  await page.locator('#login-email').fill(DEV_EMAIL)
  await page.locator('#login-password').fill(DEV_PASSWORD)
  await page.getByRole('button', { name: /Prihlásiť/ }).click()
  await expect(signedIn(page)).toBeVisible()
}

/** Opens a page from the top menu (desktop): header pills, icons and the expense tabs. */
export async function openFromMenu(page: Page, ...names: string[]) {
  for (const name of names) await page.getByRole('button', { name, exact: true }).locator('visible=true').first().click()
}

/** A name no seeded or earlier row has, so a test only sees its own data. */
export function unique(prefix: string) {
  return `${prefix} ${Date.now().toString(36)}`
}

/** The profile button in the top bar exists only once signed in. */
export function signedIn(page: Page) {
  return page.getByRole('button', { name: 'Profil' }).first()
}
