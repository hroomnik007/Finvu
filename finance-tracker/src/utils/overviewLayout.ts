// Which cards Prehľad shows and in what order ("Usporiadať Prehľad"). A display
// choice of the device, like the compact menu: phone and computer keep their own.
export const OVERVIEW_CARDS = ['balance', 'upcoming', 'budget', 'forecast', 'savings', 'categories', 'heatmap'] as const
export type OverviewCard = typeof OVERVIEW_CARDS[number]

/** The phone: one column, so an order is all there is. */
export interface OverviewLayout { order: OverviewCard[]; hidden: OverviewCard[] }

const PHONE_KEY = 'finvu_overview_phone'
const DESKTOP_KEY = 'finvu_overview_desktop'
const isCard = (v: unknown): v is OverviewCard => (OVERVIEW_CARDS as readonly unknown[]).includes(v)
const cardsIn = (v: unknown): OverviewCard[] => (Array.isArray(v) ? [...new Set(v.filter(isCard))] : [])

function readJson(raw: string | null): { order?: unknown; hidden?: unknown } | null {
  try { return JSON.parse(raw ?? 'null') as { order?: unknown; hidden?: unknown } | null } catch { return null }
}

/** Whatever was stored, every known card is in the order exactly once (a card added later goes to the end). */
export function parseLayout(raw: string | null): OverviewLayout {
  const stored = readJson(raw)
  const order = cardsIn(stored?.order)
  return { order: [...order, ...OVERVIEW_CARDS.filter(c => !order.includes(c))], hidden: cardsIn(stored?.hidden) }
}

export function loadLayout(): OverviewLayout {
  let raw: string | null = null
  try { raw = localStorage.getItem(PHONE_KEY) } catch { /* private mode */ }
  return parseLayout(raw)
}

export function saveLayout(layout: OverviewLayout): void {
  try { localStorage.setItem(PHONE_KEY, JSON.stringify(layout)) } catch { /* private mode */ }
}

/** Swaps a card with its neighbour among `available` (cards the account cannot show are skipped). */
export function moveCard(order: OverviewCard[], card: OverviewCard, dir: -1 | 1, available: OverviewCard[]): OverviewCard[] {
  const listed = order.filter(c => available.includes(c))
  const other = listed[listed.indexOf(card) + dir]
  if (!other || !listed.includes(card)) return order
  return order.map(c => (c === card ? other : c === other ? card : c))
}

// ── Desktop: three columns. The budget spans the first two, above or under them;
// savings are a low strip at the bottom of the page.
export type ColumnCard = Exclude<OverviewCard, 'budget' | 'savings'>
export interface DesktopLayout { columns: [ColumnCard[], ColumnCard[], ColumnCard[]]; budgetTop: boolean; hidden: OverviewCard[] }

export const defaultDesktop = (): DesktopLayout => ({
  columns: [['balance'], ['heatmap'], ['upcoming', 'forecast', 'categories']], budgetTop: false, hidden: [],
})

const isColumnCard = (c: OverviewCard): c is ColumnCard => c !== 'budget' && c !== 'savings'

/** Every column card is in exactly one column; one that is missing goes back to its default column. */
export function parseDesktop(raw: string | null): DesktopLayout {
  const base = defaultDesktop()
  const stored = readJson(raw) as { columns?: unknown; budgetTop?: unknown; hidden?: unknown } | null
  const hidden = cardsIn(stored?.hidden)
  // What was stored before the three columns (an order) keeps only its hidden cards
  if (!Array.isArray(stored?.columns)) return { ...base, hidden }
  const seen = new Set<OverviewCard>()
  const columns = [0, 1, 2].map(i => cardsIn((stored.columns as unknown[])[i]).filter(isColumnCard).filter(c => !seen.has(c) && !!seen.add(c))) as DesktopLayout['columns']
  base.columns.forEach((cards, i) => cards.forEach(c => { if (!seen.has(c)) columns[i].push(c) }))
  return { columns, budgetTop: stored.budgetTop === true, hidden }
}

export function loadDesktop(): DesktopLayout {
  let raw: string | null = null
  try { raw = localStorage.getItem(DESKTOP_KEY) } catch { /* private mode */ }
  return parseDesktop(raw)
}

export function saveDesktop(layout: DesktopLayout): void {
  try { localStorage.setItem(DESKTOP_KEY, JSON.stringify(layout)) } catch { /* private mode */ }
}

/** Puts a card into a column before the card `before` (at its end without one). */
export function placeCard(columns: DesktopLayout['columns'], card: ColumnCard, column: number, before?: ColumnCard): DesktopLayout['columns'] {
  return columns.map((cards, i) => {
    const rest = cards.filter(c => c !== card)
    if (i !== column) return rest
    const at = before ? rest.indexOf(before) : -1
    return at < 0 ? [...rest, card] : [...rest.slice(0, at), card, ...rest.slice(at)]
  }) as DesktopLayout['columns']
}
