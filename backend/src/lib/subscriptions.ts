// Spots subscriptions hiding among one-off expenses: the same merchant charged
// once a month, for at least 3 months in a row, on about the same day and for
// about the same amount, that the user has not yet set up as a fixed expense.
// Pure functions: the controller feeds in the user's own rows.

export interface VariableRow {
  date: string; // YYYY-MM-DD
  amount: string | number;
  description: string | null;
  categoryId: string | null;
}

export interface FixedSeriesRow {
  description: string | null; // JSON { l, n, d } or plain text
  amount: string | number;
  date: string;
  endedOn?: string | null;
}

export interface SubscriptionSuggestion {
  /** Normalized merchant name: what a dismissal is stored under */
  key: string;
  /** Readable name for the card */
  name: string;
  amount: number;
  /** Usual day of the charge, 1-28 (what the fixed-expense form accepts) */
  dayOfMonth: number;
  categoryId: string | null;
  occurrences: number;
  lastDate: string;
  /** Expected date of the next charge: where a fixed expense should start */
  nextDate: string;
}

export const MIN_OCCURRENCES = 3;
export const DAY_TOLERANCE = 4;
export const AMOUNT_TOLERANCE = 0.05;

// Words bank statements add around merchant names
const NOISE = new Set([
  "platba", "kartou", "karta", "karty", "kartu", "card", "payment", "purchase", "nakup", "transakcia",
  "transakce", "platba", "pos", "sepa", "inkaso", "trvaly", "prikaz", "debit", "ref", "vs", "ks", "ss",
  "eur", "czk", "pln", "huf", "usd", "com", "www", "sk", "cz", "pl", "hu", "eu", "net", "the", "and",
  "srl", "sro", "s", "r", "o", "as", "ltd", "inc", "gmbh", "bv", "ab",
]);

// Longer "words" are not merchant names; the cap keeps comparing names cheap
const MAX_TOKEN_LENGTH = 28;

function tokensOf(text: string): string[] {
  return text
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(t => t.length > 1 && !/\d/.test(t) && !NOISE.has(t))
    .map(t => t.slice(0, MAX_TOKEN_LENGTH));
}

/** Merchant name without card numbers, dates, references and bank boilerplate. */
export function normalizeDescription(description: string | null): string {
  return tokensOf(description ?? "").slice(0, 4).join(" ");
}

// A normalized name (words of a-z only) ready for many comparisons: its bigrams
// as numbers 0-675, counted against a shared scratch table.
interface PreparedName { name: string; words: number; bigrams: number[] }
const scratch = new Int16Array(26 * 26);

function prepareName(name: string): PreparedName {
  const c = name.replace(/ /g, "");
  const bigrams: number[] = [];
  for (let i = 0; i < c.length - 1; i++) bigrams.push((c.charCodeAt(i) - 97) * 26 + c.charCodeAt(i + 1) - 97);
  return { name, words: name.split(" ").length, bigrams };
}

const SIMILARITY = 0.8; // Dice coefficient of the bigrams

// The first candidate with the same merchant name. The searched name is counted
// into the table once; a comparison stops as soon as it can't succeed any more.
function findSameName<T extends { prepared: PreparedName }>(name: PreparedName, candidates: T[]): T | undefined {
  if (!name.name) return undefined;
  for (const g of name.bigrams) scratch[g]++;
  const found = candidates.find(({ prepared: c }) => {
    if (!c.name) return false;
    if (c.name === name.name) return true;
    // One name continues the other ("spotify" / "spotify premium")
    if (c.words !== name.words) {
      const [short, long] = c.words < name.words ? [c.name, name.name] : [name.name, c.name];
      if (short.length >= 4 && long.startsWith(`${short} `)) return true;
    }
    const total = name.bigrams.length + c.bigrams.length;
    if (2 * Math.min(name.bigrams.length, c.bigrams.length) < SIMILARITY * total || total === 0) return false;
    let missesLeft = c.bigrams.length - (SIMILARITY * total) / 2 + 1e-9;
    let i = 0;
    for (; i < c.bigrams.length && missesLeft >= 0; i++) if (scratch[c.bigrams[i]]-- <= 0) missesLeft--;
    while (i > 0) scratch[c.bigrams[--i]]++;
    return missesLeft >= 0;
  });
  for (const g of name.bigrams) scratch[g] = 0;
  return found;
}

/** Two normalized names that are the same merchant ("spotify" / "spotify premium"). */
export function similarNames(a: string, b: string): boolean {
  return !!findSameName(prepareName(a), [{ prepared: prepareName(b) }]);
}

function labelOf(description: string | null): string {
  if (!description) return "";
  try {
    const obj = JSON.parse(description);
    if (obj && typeof obj.l === "string") return obj.l;
  } catch { /* plain text */ }
  return description;
}

function fixedDay(description: string | null, date: string): number {
  try {
    const obj = JSON.parse(description ?? "");
    if (obj && typeof obj.d === "number") return obj.d;
  } catch { /* plain text */ }
  return Number(date.slice(8, 10));
}

const monthIndex = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
const daysIn = (mi: number) => new Date(Date.UTC(Math.floor(mi / 12), (mi % 12) + 1, 0)).getUTCDate();
const dayOf = (iso: string) => Number(iso.slice(8, 10));
const isoOf = (mi: number, day: number) =>
  `${Math.floor(mi / 12)}-${String((mi % 12) + 1).padStart(2, "0")}-${String(Math.min(day, daysIn(mi))).padStart(2, "0")}`;

// Days apart within a month, with the usual day clamped to short months (31st -> 28 Feb)
function dayDistance(usualDay: number, iso: string): number {
  return Math.abs(Math.min(usualDay, daysIn(monthIndex(iso))) - dayOf(iso));
}

const close = (a: number, b: number) => Math.abs(a - b) <= AMOUNT_TOLERANCE * Math.max(a, b);

function displayName(description: string): string {
  const cleaned = description.split(/\s+/).filter(t => !/\d{3,}/.test(t)).join(" ").trim();
  const name = cleaned || description.trim();
  return name.length > 60 ? `${name.slice(0, 57)}…` : name;
}

interface Item { mi: number; date: string; amount: number; key: string; description: string; categoryId: string | null }

/**
 * @param variable the user's own one-off expenses (any order)
 * @param fixed    the user's own fixed-expense rows (every row of every series)
 * @param today    YYYY-MM-DD in the app's time zone
 * @param dismissed normalized names the user hid
 */
export function detectSubscriptions(
  variable: VariableRow[],
  fixed: FixedSeriesRow[],
  today: string,
  dismissed: Iterable<string> = [],
): SubscriptionSuggestion[] {
  const hidden = new Set(dismissed);
  const items: Item[] = variable
    .map(r => ({
      mi: monthIndex(r.date),
      date: r.date,
      amount: Math.round(Number(r.amount) * 100) / 100,
      key: normalizeDescription(r.description),
      description: (r.description ?? "").trim(),
      categoryId: r.categoryId,
    }))
    .filter(i => i.key && i.amount > 0 && i.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date));

  // Group by merchant. A name always lands in the same group, so each distinct
  // one is compared only once.
  interface Cluster { key: string; prepared: PreparedName; items: Item[]; byMonth: Map<number, Item[]> }
  const clusters: Cluster[] = [];
  const clusterOf = new Map<string, Cluster>();
  for (const it of items) {
    let c = clusterOf.get(it.key);
    if (!c) {
      const prepared = prepareName(it.key);
      c = findSameName(prepared, clusters);
      if (!c) { c = { key: it.key, prepared, items: [], byMonth: new Map() }; clusters.push(c); }
      clusterOf.set(it.key, c);
    }
    c.items.push(it);
    const month = c.byMonth.get(it.mi);
    if (month) month.push(it); else c.byMonth.set(it.mi, [it]);
  }

  // Running fixed expenses, one per series (its latest row)
  const series = new Map<string, FixedSeriesRow>();
  for (const f of fixed) {
    const k = f.description ?? "";
    const prev = series.get(k);
    if (!prev || f.date > prev.date) series.set(k, f);
  }
  const running = [...series.values()]
    .filter(f => !f.endedOn || f.endedOn > today)
    .map(f => ({ prepared: prepareName(normalizeDescription(labelOf(f.description))), amount: Number(f.amount), day: fixedDay(f.description, f.date) }));

  // Whether a running fixed expense already carries this merchant's name
  const coveredNames = new Map<string, boolean>();
  function nameIsCovered(key: string): boolean {
    let covered = coveredNames.get(key);
    if (covered === undefined) {
      covered = !!findSameName(prepareName(key), running);
      coveredNames.set(key, covered);
    }
    return covered;
  }

  const todayMi = monthIndex(today);
  const out: SubscriptionSuggestion[] = [];

  for (const c of clusters) {
    // Any charge from this or last month can anchor the run: the latest row may be a one-off purchase
    for (let a = c.items.length - 1; a >= 0 && c.items[a].mi >= todayMi - 1; a--) {
      const found = runFrom(c, c.items[a]);
      if (found) { out.push(found); break; }
    }
  }

  function runFrom(cluster: Cluster, anchor: Item): SubscriptionSuggestion | null {
    const usualDay = dayOf(anchor.date);
    // Walk back month by month from the anchor
    const run: Item[] = [anchor];
    for (let mi = anchor.mi - 1; ; mi--) {
      const fits = (cluster.byMonth.get(mi) ?? []).filter(i => close(i.amount, anchor.amount) && dayDistance(usualDay, i.date) <= DAY_TOLERANCE);
      if (!fits.length) break;
      fits.sort((x, y) => dayDistance(usualDay, x.date) - dayDistance(usualDay, y.date));
      run.unshift(fits[0]);
    }
    if (run.length < MIN_OCCURRENCES) return null;

    // Several same-sized charges a month (coffee, lunch) are a habit, not a subscription
    const first = run[0].mi;
    const sameSized = cluster.items.filter(i => i.mi >= first && close(i.amount, anchor.amount)).length;
    if (sameSized > run.length) return null;

    // Still going: charged this month, or last month and this month's charge is not overdue
    const lastMi = anchor.mi;
    const stillDue = lastMi === todayMi
      || (lastMi === todayMi - 1 && dayOf(today) <= Math.min(usualDay, daysIn(todayMi)) + DAY_TOLERANCE);
    if (!stillDue) return null;

    const keys = [...new Set([cluster.key, ...run.map(i => i.key)])];
    if (keys.some(k => hidden.has(k))) return null;

    const covered = keys.some(nameIsCovered)
      || running.some(f => close(f.amount, anchor.amount) && Math.abs(f.day - Math.min(usualDay, 28)) <= DAY_TOLERANCE);
    if (covered) return null;

    // Next charge: next month when this month's is booked, otherwise this month's
    const nextMi = lastMi === todayMi ? todayMi + 1 : todayMi;
    return {
      key: anchor.key,
      name: displayName(anchor.description),
      amount: anchor.amount,
      dayOfMonth: Math.min(usualDay, 28),
      categoryId: anchor.categoryId,
      occurrences: run.length,
      lastDate: anchor.date,
      nextDate: isoOf(nextMi, usualDay),
    };
  }

  return out.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
}

export interface PriceChange {
  /** Normalized merchant name: what "not a change" is stored under */
  key: string;
  /** The fixed expense's own label, to find it in the list */
  fixedLabel: string;
  oldAmount: number;
  newAmount: number;
  /** Date of the charge with the new amount */
  date: string;
}

/**
 * N1 (2026-12-09): a running monthly fixed expense whose latest charge in the
 * statement (this month or last, same merchant) has another amount, e.g.
 * Netflix 11,99 -> 13,99. Only plausible price moves (half to double).
 */
export function detectPriceChanges(
  variable: VariableRow[],
  fixed: FixedSeriesRow[],
  today: string,
  dismissed: Iterable<string> = [],
): PriceChange[] {
  const hidden = new Set(dismissed);
  const todayMi = monthIndex(today);
  const recent = variable
    .map(r => ({ date: r.date, amount: Math.round(Number(r.amount) * 100) / 100, key: normalizeDescription(r.description) }))
    .filter(i => i.key && i.amount > 0 && i.date <= today && monthIndex(i.date) >= todayMi - 1)
    .sort((a, b) => b.date.localeCompare(a.date));
  // Only the latest charge of each name can be the first match
  const latestByName = new Map<string, { prepared: PreparedName; date: string; amount: number }>();
  for (const i of recent) if (!latestByName.has(i.key)) latestByName.set(i.key, { prepared: prepareName(i.key), date: i.date, amount: i.amount });
  const charges = [...latestByName.values()];

  const series = new Map<string, FixedSeriesRow>();
  for (const f of fixed) {
    const k = f.description ?? "";
    const prev = series.get(k);
    if (!prev || f.date > prev.date) series.set(k, f);
  }

  const out: PriceChange[] = [];
  for (const f of series.values()) {
    if (f.endedOn && f.endedOn <= today) continue;
    // Monthly ones only: a quarterly / yearly charge is compared in its own month
    try { const o = JSON.parse(f.description ?? ""); if (o && typeof o.p === "number" && o.p !== 1) continue; } catch { /* plain text */ }
    const label = labelOf(f.description);
    const key = normalizeDescription(label);
    if (!key || hidden.has(key)) continue;
    const oldAmount = Number(f.amount);
    const hit = findSameName(prepareName(key), charges);
    if (!hit || close(hit.amount, oldAmount)) continue;
    if (hit.amount < oldAmount / 2 || hit.amount > oldAmount * 2) continue;
    out.push({ key, fixedLabel: label, oldAmount, newAmount: hit.amount, date: hit.date });
  }
  return out.sort((a, b) => a.fixedLabel.localeCompare(b.fixedLabel));
}
