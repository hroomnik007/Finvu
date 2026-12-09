import { parseAmountInput } from './amountInput'
import { toLocalISO } from './format'

/** "yesterday" in the app's languages; matched at the end of the text, any case. */
const YESTERDAY = ['včera', 'wczoraj', 'tegnap', 'yesterday']

export interface QuickEntry {
  amount: number | null
  description: string
  /** YYYY-MM-DD when the text ends with "včera", otherwise null (keep the form's date). */
  date: string | null
}

/**
 * One line typed at the top of the expense form: "kaufland 42,30", "42,30 kaufland",
 * "kaufland 42,30 včera". The last number is the amount (either separator, a
 * currency sign is ignored), "včera" at the end moves the date to yesterday, the
 * rest is the description.
 */
export function parseQuickEntry(text: string, today: Date): QuickEntry {
  const tokens = text.trim().split(/\s+/).filter(Boolean)
  let date: string | null = null
  if (tokens.length && YESTERDAY.includes(tokens[tokens.length - 1].toLocaleLowerCase())) {
    tokens.pop()
    date = toLocalISO(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1))
  }
  let amount: number | null = null
  for (let i = tokens.length - 1; i >= 0; i--) {
    const bare = tokens[i].replace(/^[€$£]|(€|eur|kč|czk|zł|pln|ft|huf)$/i, '')
    if (!/^\d+([.,]\d{1,2})?$/.test(bare)) continue
    const n = parseAmountInput(bare)
    if (n !== null && n > 0) { amount = n; tokens.splice(i, 1); break }
  }
  return { amount, description: tokens.join(' '), date }
}
