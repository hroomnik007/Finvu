// Which cards Prehľad shows and in what order ("Usporiadať Prehľad"). A display
// choice of the device, like the compact menu: phone and computer keep their own.
export const OVERVIEW_CARDS = ['balance', 'budget', 'savings', 'forecast', 'upcoming', 'categories', 'heatmap'] as const
export type OverviewCard = typeof OVERVIEW_CARDS[number]

export interface OverviewLayout { order: OverviewCard[]; hidden: OverviewCard[] }

const DEFAULT_ORDER: Record<'phone' | 'desktop', OverviewCard[]> = {
  phone: [...OVERVIEW_CARDS],
  desktop: ['balance', 'categories', 'savings', 'budget', 'forecast', 'upcoming', 'heatmap'],
}

const keyOf = (wide: boolean) => (wide ? 'finvu_overview_desktop' : 'finvu_overview_phone')
const isCard = (v: unknown): v is OverviewCard => (OVERVIEW_CARDS as readonly unknown[]).includes(v)
const cardsIn = (v: unknown): OverviewCard[] => (Array.isArray(v) ? [...new Set(v.filter(isCard))] : [])

function readJson(raw: string | null): { order?: unknown; hidden?: unknown } | null {
  try { return JSON.parse(raw ?? 'null') as { order?: unknown; hidden?: unknown } | null } catch { return null }
}

/** Whatever was stored, every known card is in the order exactly once (a card added later goes to the end). */
export function parseLayout(raw: string | null, wide: boolean): OverviewLayout {
  const base = DEFAULT_ORDER[wide ? 'desktop' : 'phone']
  const stored = readJson(raw)
  const order = cardsIn(stored?.order)
  return { order: [...order, ...base.filter(c => !order.includes(c))], hidden: cardsIn(stored?.hidden) }
}

export function loadLayout(wide: boolean): OverviewLayout {
  let raw: string | null = null
  try { raw = localStorage.getItem(keyOf(wide)) } catch { /* private mode */ }
  return parseLayout(raw, wide)
}

export function saveLayout(wide: boolean, layout: OverviewLayout): void {
  try { localStorage.setItem(keyOf(wide), JSON.stringify(layout)) } catch { /* private mode */ }
}

/** Swaps a card with its neighbour among `available` (cards the account cannot show are skipped). */
export function moveCard(order: OverviewCard[], card: OverviewCard, dir: -1 | 1, available: OverviewCard[]): OverviewCard[] {
  const listed = order.filter(c => available.includes(c))
  const other = listed[listed.indexOf(card) + dir]
  if (!other || !listed.includes(card)) return order
  return order.map(c => (c === card ? other : c === other ? card : c))
}

// Rough card heights on the desktop, only to choose the shortest column
const HEIGHT: Record<OverviewCard, number> = { balance: 400, categories: 400, budget: 300, savings: 170, forecast: 170, upcoming: 300, heatmap: 380 }

export interface DesktopColumns {
  /** The two left columns, split into blocks by the two-column-wide budget */
  left: { wide?: OverviewCard; columns: [OverviewCard[], OverviewCard[]] }[]
  right: OverviewCard[]
}

/** Cards in reading order, each into the shortest of three columns; the budget spans the first two. */
export function desktopColumns(cards: OverviewCard[]): DesktopColumns {
  const heights = [0, 0, 0]
  const left: DesktopColumns['left'] = [{ columns: [[], []] }]
  const right: OverviewCard[] = []
  for (const card of cards) {
    if (card === 'budget') {
      heights[0] = heights[1] = Math.max(heights[0], heights[1]) + HEIGHT.budget
      left.push({ wide: card, columns: [[], []] })
      continue
    }
    const at = heights.indexOf(Math.min(...heights))
    heights[at] += HEIGHT[card]
    if (at === 2) right.push(card)
    else left[left.length - 1].columns[at].push(card)
  }
  return { left, right }
}
