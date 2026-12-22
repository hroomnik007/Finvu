import { expect, test } from '@playwright/test'
import { login, openFromSidebar, unique } from './helpers'

function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bratislava' }).format(new Date())
}

test('import a Revolut CSV statement and find its rows among the expenses', async ({ page }) => {
  const shop = unique('E2E Billa')
  const topUp = unique('E2E Top-up')
  // Duplicates are matched by date and amount, so amounts differ per run too
  const cents = (min: number) => (min + Math.floor(Math.random() * 90_000) / 100).toFixed(2)
  const spent = cents(5)
  const topped = cents(100)
  const d = today()
  const csv = [
    'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance',
    `CARD_PAYMENT,Current,${d} 09:12:00,${d} 10:00:00,${shop},-${spent},0.00,EUR,COMPLETED,92.50`,
    `TOPUP,Current,${d} 08:00:00,${d} 08:00:00,${topUp},${topped},0.00,EUR,COMPLETED,100.00`,
    `CARD_PAYMENT,Current,${d} 11:00:00,,E2E Declined,-3.00,0.00,EUR,DECLINED,92.50`,
  ].join('\n')

  await login(page)
  await openFromSidebar(page, 'Nastavenia')
  await page.getByRole('button', { name: 'Dáta', exact: true }).first().click()
  await page.getByRole('button', { name: 'Importovať', exact: true }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Import výpisu')).toBeVisible()
  await dialog.locator('input[type=file]').setInputFiles({ name: 'revolut.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })

  // The declined payment is left out; the other two are selected
  await expect(dialog.getByText(shop)).toBeVisible()
  await expect(dialog.getByText('E2E Declined')).toHaveCount(0)
  await dialog.getByRole('button', { name: /^Importovať \(2\)/ }).click()
  await expect(dialog.getByText(/Importované 2 transakcie/)).toBeVisible()

  // The same statement again: both rows are flagged as possible duplicates and left unselected
  const file = { name: 'revolut.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }
  await dialog.getByRole('button', { name: /Zavrieť|Hotovo|Zatvoriť/ }).first().click()
  await page.getByRole('button', { name: 'Importovať', exact: true }).click()
  await dialog.locator('input[type=file]').setInputFiles(file)
  await expect(dialog.getByText(/2 možné duplikáty/)).toBeVisible()
  await expect(dialog.getByRole('button', { name: /^Importovať \(0\)/ })).toBeDisabled()

  await page.keyboard.press('Escape')
  await openFromSidebar(page, 'Výdavky', 'Variabilné')
  await expect(page.getByText(shop, { exact: true }).locator('visible=true').first()).toBeVisible()
})
