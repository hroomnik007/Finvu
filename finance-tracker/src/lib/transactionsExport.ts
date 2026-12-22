// Export of transactions for a period as CSV, PDF or XLSX (Settings → Dáta).
import { getAllTransactions } from '../api/allTransactions'
import { getCategories } from '../api/categories'
import type { ExportPeriod } from '../components/ExportDataModal'
import type { Translations } from '../i18n'
import type { ApiTransaction } from '../types'

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

// Prevents CSV/formula injection: a field starting with =, +, -, @, tab or
// CR would be interpreted as a live formula by Excel/Sheets when the user
// opens the exported file (e.g. a transaction description of
// `=HYPERLINK("http://evil.example","x")`).
export function sanitizeSpreadsheetField(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
}

export function periodToIsoRange(period: ExportPeriod): { fromISO: string; toISO: string } {
  const fromISO = `${period.fromYear}-${String(period.fromMonth).padStart(2, '0')}-01`
  const lastDay = new Date(period.toYear, period.toMonth, 0).getDate()
  const toISO = `${period.toYear}-${String(period.toMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
  return { fromISO, toISO }
}

// Shared by CSV/PDF/XLSX export so all three formats agree on what "the
// selected period" means.
// A transfer between household members has no category: the column names it.
async function fetchTransactionsInRange(fromISO: string, toISO: string, transferLabel = 'Prevod v domácnosti'): Promise<ApiTransaction[]> {
  const all = await getAllTransactions({})
  return all
    .filter(t => t.date >= fromISO && t.date <= toISO)
    .map(t => (t.isTransfer ? { ...t, categoryName: transferLabel } : t))
}

export function transactionsCsv(transactions: ApiTransaction[]): string {
  const rows = transactions.map(t =>
    `${t.date},${t.type},"${sanitizeSpreadsheetField((t.categoryName ?? '').replace(/"/g, "'"))}","${sanitizeSpreadsheetField((t.description ?? '').replace(/"/g, "'"))}",${t.amount}`
  )
  return ['Dátum,Typ,Kategória,Poznámka,Suma', ...rows].join('\n')
}

export async function exportCsv(fromISO: string, toISO: string) {
  const transactions = await fetchTransactionsInRange(fromISO, toISO)
  downloadBlob(
    new Blob([transactionsCsv(transactions)], { type: 'text/csv;charset=utf-8;' }),
    `finvu-export-${fromISO}_${toISO}.csv`
  )
}

export async function exportPdf(
  fromISO: string, toISO: string, period: ExportPeriod,
  { t, locale, currency }: { t: Translations; locale: string; currency: string },
) {
  const transactions = await fetchTransactionsInRange(fromISO, toISO, t.household.transfer)
  const fromLabel = `${t.months[period.fromMonth - 1]} ${period.fromYear}`
  const toLabel = `${t.months[period.toMonth - 1]} ${period.toYear}`
  const rangeLabel = fromLabel === toLabel ? fromLabel : `${fromLabel} – ${toLabel}`

  // pdfExport (jsPDF + embedded Unicode font) is heavy — load it on demand.
  const { generateTransactionsPdf } = await import('./pdfExport')
  await generateTransactionsPdf({
    transactions: transactions.map(tx => ({
      date: tx.date,
      type: tx.type,
      categoryName: tx.categoryName,
      description: tx.description,
      amount: tx.amount,
    })),
    title: t.settings.exportPdfTitle,
    rangeLabel,
    incomeLabel: t.expenses.categories.typeIncome,
    expenseLabel: t.expenses.categories.typeExpense,
    fileName: `finvu-export-${fromISO}_${toISO}.pdf`,
    locale,
    currency,
    labels: {
      date: t.settings.pdfColDate,
      type: t.settings.pdfColType,
      category: t.settings.pdfColCategory,
      note: t.settings.pdfColNote,
      amount: t.settings.pdfColAmount,
      empty: t.settings.pdfEmpty,
      generatedOn: t.settings.pdfGeneratedOn,
    },
  })
}

export async function exportXlsx(fromISO: string, toISO: string) {
  // xlsx is heavy — load it only when the user actually exports
  const [XLSX, transactions, { data: categories }] = await Promise.all([
    import('@e965/xlsx'),
    fetchTransactionsInRange(fromISO, toISO),
    getCategories(),
  ])

  const transactionRows = transactions.map(t => ({
    Dátum: t.date,
    Typ: t.type,
    Kategória: sanitizeSpreadsheetField(t.categoryName ?? ''),
    Poznámka: sanitizeSpreadsheetField(t.description ?? ''),
    Suma: t.amount,
  }))
  const categoryRows = categories.map(c => ({
    Názov: sanitizeSpreadsheetField(c.name),
    Typ: c.type,
    Limit: c.budgetLimit ?? '',
  }))

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(transactionRows), 'Transakcie')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(categoryRows), 'Kategórie')

  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  downloadBlob(
    new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `finvu-export-${fromISO}_${toISO}.xlsx`
  )
}
