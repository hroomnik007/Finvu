import { describe, expect, it } from 'vitest'
import { parseStatementAmount as p, statementRowAmount } from './statementAmount'

describe('parseStatementAmount', () => {
  it('reads thousands and decimal separators of either kind', () => {
    for (const s of ['1234.56', '1234,56', '1 234,56', '1\u00a0234,56', '1.234,56', '1,234.56']) expect(p(s)).toBe(1234.56)
    expect(p('1.234.567')).toBe(1234567)
    expect(p('1.234.567,89')).toBe(1234567.89)
    expect(p('12.5')).toBe(12.5)
    expect(p('100')).toBe(100)
  })
  it('knows every way a bank writes money out', () => {
    for (const s of ['-50,00', '50,00-', '(50,00)', '−50,00', '- 50,00', '€-50.00', '-€50.00', '50,00- EUR', '-50.00 EUR']) expect(p(s)).toBe(-50)
  })
  it('ignores currency marks and unreadable cells', () => {
    expect(p('50,00 EUR')).toBe(50)
    expect(p('+50,00 €')).toBe(50)
    expect(p('50 Kč.')).toBe(50)
    expect(p('Fr. 50')).toBe(50)
    expect(p(',50')).toBe(0.5)
    for (const s of ['', undefined, '-', 'abc']) expect(p(s)).toBe(0)
  })
})

describe('statementRowAmount', () => {
  it('uses the signed column when it is there', () => {
    expect(statementRowAmount({ Suma: '-12,00', Debet: '99' }, ['Suma'])).toBe(-12)
  })
  it('falls back to separate credit and debit columns', () => {
    expect(statementRowAmount({ Kredit: '', Debet: '12,00' }, ['Suma'])).toBe(-12)
    expect(statementRowAmount({ Debet: '-12,00' }, ['Suma'])).toBe(-12)
    expect(statementRowAmount({ Kredit: '30,00', Debet: '' }, ['Suma'])).toBe(30)
    expect(statementRowAmount({}, ['Suma'])).toBe(0)
  })
})
