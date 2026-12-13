import { describe, expect, it } from 'vitest'
import { periodToIsoRange, sanitizeSpreadsheetField, transactionsCsv } from './transactionsExport'
import type { ApiTransaction } from '../types'

describe('transactionsExport', () => {
  it('neutralises spreadsheet formulas', () => {
    expect(sanitizeSpreadsheetField('=HYPERLINK("x")')).toBe(`'=HYPERLINK("x")`)
    expect(sanitizeSpreadsheetField('-5')).toBe(`'-5`)
    expect(sanitizeSpreadsheetField('Nájom')).toBe('Nájom')
  })

  it('turns a month range into ISO dates with the real last day', () => {
    expect(periodToIsoRange({ fromYear: 2026, fromMonth: 2, toYear: 2026, toMonth: 2 })).toEqual({ fromISO: '2026-02-01', toISO: '2026-02-28' })
    expect(periodToIsoRange({ fromYear: 2025, fromMonth: 11, toYear: 2026, toMonth: 12 })).toEqual({ fromISO: '2025-11-01', toISO: '2026-12-31' })
  })

  it('writes a CSV with a header and quoted, sanitised text fields', () => {
    const tx = { date: '2026-12-01', type: 'expense', categoryName: 'Jedlo', description: '=cmd "x"', amount: 12.5 } as unknown as ApiTransaction
    expect(transactionsCsv([tx]).split('\n')).toEqual([
      'Dátum,Typ,Kategória,Poznámka,Suma',
      `2026-12-01,expense,"Jedlo","'=cmd 'x'",12.5`,
    ])
  })
})
