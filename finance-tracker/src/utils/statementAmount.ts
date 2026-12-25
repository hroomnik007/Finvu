// Amounts as bank exports write them: "1 234,56", "1.234,56", "1,234.56",
// "-50.00", "50,00-", "(50,00)", "−50,00 EUR". Negative means money out.

const NEGATIVE = /^[^\d]*[-−–]|[-−–][^\d]*$|^\s*\(.*\)\s*$/

/** 0 when there is no readable amount. */
export function parseStatementAmount(raw: string | undefined): number {
  if (!raw) return 0
  // From the first digit on, so a currency mark with a dot ("Fr. 50") is no decimal
  const digits = /[.,]?\d[\d\s.,]*/.exec(raw)?.[0].replace(/\s/g, '').replace(/[.,]+$/, '')
  if (!digits) return 0

  // The last separator is the decimal one, unless it repeats ("1.234.567") or
  // another kind follows it. A lone "1.234" stays a decimal number, as before.
  const last = Math.max(digits.lastIndexOf('.'), digits.lastIndexOf(','))
  const sep = digits[last]
  const isDecimal = last !== -1 && digits.indexOf(sep) === last
  const int = (isDecimal ? digits.slice(0, last) : digits).replace(/[.,]/g, '')
  const value = Number(`${int || '0'}.${isDecimal ? digits.slice(last + 1) : '0'}`)
  if (!Number.isFinite(value) || value === 0) return 0
  return NEGATIVE.test(raw) ? -value : value
}

type Cells = Record<string, string | undefined>

/**
 * Signed amount of a row: the first filled signed column, otherwise the separate
 * credit and debit columns. A debit is money out whatever sign the bank gives it.
 */
export function statementRowAmount(row: Cells, signedColumns: string[]): number {
  for (const name of signedColumns) {
    const amount = parseStatementAmount(row[name])
    if (amount !== 0) return amount
  }
  const credit = parseStatementAmount(row['Kredit'])
  if (credit !== 0) return credit
  const debit = parseStatementAmount(row['Debet'])
  return debit === 0 ? 0 : -Math.abs(debit)
}
