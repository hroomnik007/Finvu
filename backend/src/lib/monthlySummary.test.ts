import { describe, expect, it } from "vitest";
import { monthlyEmailText, resolveEmailLang } from "./monthlyEmailText";
import {
  monthRows, totals, savingsRate, topCategories, largestPayment, categoriesOverLimit, upcomingPayments, memberSplit,
  escapeHtml, type RawTx,
} from "./monthlySummary";
import { renderSummaryHtml, type SummaryData } from "./monthlyEmailHtml";

const tx = (o: Partial<RawTx>): RawTx => ({
  userId: "u1", type: "expense", amount: "10", categoryId: null, description: null,
  date: "2026-10-05", isFixed: false, endedOn: null, ...o,
});

describe("monthRows", () => {
  const txs: RawTx[] = [
    tx({ type: "income", amount: "2000", description: "Plat", date: "2026-01-10", isFixed: true }),
    tx({ type: "income", amount: "2300", description: "Plat", date: "2026-06-10", isFixed: true }),
    tx({ amount: "650", description: JSON.stringify({ l: "Nájom", n: "", d: 5 }), date: "2026-01-05", isFixed: true }),
    tx({ amount: "40", description: "Obed", date: "2026-10-12" }),
    tx({ amount: "99", description: "Septembrová", date: "2026-09-12" }),
  ];

  it("uses the latest price of a recurring series and only the month's one-offs", () => {
    const rows = monthRows(txs, 2026, 10);
    expect(totals(rows)).toEqual({ income: 2300, expense: 690 });
    expect(rows.find((r) => r.fixed && r.type === "expense")?.label).toBe("Nájom");
  });

  it("leaves out an ended series", () => {
    const ended = txs.map((t) => (t.isFixed ? { ...t, endedOn: "2026-10-01" } : t));
    expect(totals(monthRows(ended, 2026, 10))).toEqual({ income: 0, expense: 40 });
    expect(totals(monthRows(ended, 2026, 9)).income).toBe(2300);
  });
});

describe("savingsRate", () => {
  it("is the share of income kept, null without income", () => {
    expect(savingsRate(2000, 1500)).toBeCloseTo(0.25);
    expect(savingsRate(0, 100)).toBeNull();
  });
});

describe("topCategories / largestPayment", () => {
  const rows = monthRows([
    tx({ amount: "50", categoryId: "a" }), tx({ amount: "70", categoryId: "b" }), tx({ amount: "30", categoryId: "a" }),
    tx({ amount: "5", categoryId: null }), tx({ amount: "900", type: "income", categoryId: "a" }),
  ], 2026, 10);
  it("ranks expense categories by amount", () => {
    const { top, rest } = topCategories(rows, [], new Map([["a", "Jedlo"], ["b", "Auto"]]), "Bez kategórie", 2);
    expect(top).toEqual([{ name: "Jedlo", amount: 80, prev: 0 }, { name: "Auto", amount: 70, prev: 0 }]);
    expect(rest).toEqual({ count: 1, amount: 5 });
  });
  it("adds up the members' copies of the same category, this month and the one before", () => {
    const names = new Map([["n1", "Nákupy"], ["n2", "nákupy "], ["b1", "Bývanie"]]);
    const family = monthRows([
      tx({ userId: "u1", amount: "60", categoryId: "n1" }), tx({ userId: "u2", amount: "50", categoryId: "n2" }),
      tx({ userId: "u1", amount: "80", categoryId: "b1" }),
    ], 2026, 10);
    const before = monthRows([
      tx({ userId: "u1", amount: "30", categoryId: "n1", date: "2026-09-05" }), tx({ userId: "u2", amount: "15", categoryId: "n2", date: "2026-09-05" }),
    ], 2026, 9);
    expect(topCategories(family, before, names, "Bez kategórie").top).toEqual([
      { name: "Nákupy", amount: 110, prev: 45 }, { name: "Bývanie", amount: 80, prev: 0 },
    ]);
  });
  it("finds the largest expense, ignoring income", () => {
    expect(largestPayment(rows)?.amount).toBe(70);
  });
});

describe("categoriesOverLimit", () => {
  const names = new Map([["u1", "Peter"], ["u2", "Jana"]]);
  const cats = [
    { id: "c1", userId: "u1", name: "Jedlo", type: "expense", limit: 200, shared: true },
    { id: "c2", userId: "u2", name: "jedlo ", type: "expense", limit: 200, shared: true },
    { id: "c3", userId: "u1", name: "Zábava", type: "expense", limit: 50, shared: false },
    { id: "c4", userId: "u2", name: "Zábava", type: "expense", limit: 50, shared: false },
  ];
  const rows = monthRows([
    tx({ userId: "u1", amount: "120", categoryId: "c1" }), tx({ userId: "u2", amount: "130", categoryId: "c2" }),
    tx({ userId: "u1", amount: "60", categoryId: "c3" }), tx({ userId: "u2", amount: "300", categoryId: "c4" }),
  ], 2026, 10);

  it("judges shared categories on the whole family with a per-member split", () => {
    const over = categoriesOverLimit("u1", cats, rows, names);
    const shared = over.find((o) => o.shared)!;
    expect(shared.spent).toBe(250);
    expect(shared.split).toEqual([{ name: "Jana", amount: 130 }, { name: "Peter", amount: 120 }]);
  });

  it("judges own categories on the user's own spending only", () => {
    const over = categoriesOverLimit("u1", cats, rows, names);
    expect(over.find((o) => o.name === "Zábava")?.spent).toBe(60);
    expect(over).toHaveLength(2);
  });
});

describe("upcomingPayments", () => {
  it("lists next month's recurring expenses", () => {
    const txs = [
      tx({ amount: "650", description: JSON.stringify({ l: "Nájom", n: "", d: 5 }), date: "2026-01-05", isFixed: true }),
      tx({ amount: "20", description: JSON.stringify({ l: "Internet", n: "", d: 15 }), date: "2026-01-15", isFixed: true, endedOn: "2026-11-01" }),
      tx({ amount: "2000", type: "income", description: "Plat", date: "2026-01-10", isFixed: true }),
    ];
    const up = upcomingPayments(txs, new Date(2026, 9, 31));
    expect(up).toEqual([{ label: "Nájom", amount: 650, day: 5 }]);
  });
});

describe("monthly e-mail", () => {
  const base: SummaryData = {
    year: 2026, month: 10, family: false,
    series: [{ month: 9, income: 1800, expense: 1000 }, { month: 10, income: 1800, expense: 800 }],
    top: [{ name: "Food", amount: 500, prev: 450 }], rest: { count: 3, amount: 300 }, largest: { label: "", amount: 650 }, over: [],
    upcoming: [{ label: "", amount: 650, day: 5 }], goals: [], members: [],
  };
  const over = { name: "Jedlo", limit: 200, spent: 250, shared: true, split: [{ name: "Jana", amount: 130 }, { name: "Peter", amount: 120 }] };
  // What a reader sees: no markup, plain spaces
  const text = (d: SummaryData) => renderSummaryHtml(d).replace(/<style>.*?<\/style>/s, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;|\s+/g, " ").replace(/ +/g, " ");

  it("escapes user text", () => {
    const html = renderSummaryHtml({
      ...base, family: true, top: [{ name: "<b>Jedlo</b>", amount: 500, prev: 0 }], over: [{ ...over, name: "<i>x</i>" }],
      goals: [{ name: "<u>Dovolenka</u>", saved: 300, target: 1000, paused: false, owner: "<s>P</s>" }],
      members: [{ name: "<em>A</em>", income: 1, expense: 1 }, { name: "B", income: 1, expense: 1 }],
      upcoming: [{ label: "<q>n</q>", amount: 1, day: 1 }], largest: { label: "<h1>l</h1>", amount: 1 },
    });
    expect(html).toContain("&lt;b&gt;Jedlo&lt;/b&gt;");
    expect(html).not.toMatch(/<(b|i|u|s|em|q|h1)>/);
    expect(escapeHtml(`a"b'c`)).toBe("a&quot;b&#39;c");
  });

  it("compares the month with the one before", () => {
    const out = text(base);
    expect(out).toContain("1 000 ,00 €");
    expect(out).toContain("56 % príjmov v septembri 44 %");
    expect(out).toContain("1 800,00 € ako v septembri");
    expect(out).toContain("800,00 € o 200,00 € menej");
    expect(out).toContain("Food · o 50,00 € viac");
    expect(out).toContain("3 ďalšie kategórie");
  });

  it("compares nothing and draws no chart in the first month", () => {
    const out = text({ ...base, series: [{ month: 9, income: 0, expense: 0 }, { month: 10, income: 1800, expense: 800 }] });
    expect(out).not.toMatch(/v septembri|viac|menej/);
    expect(out).not.toContain("Sep");
  });

  it("says what was missing when more was spent than came in", () => {
    const out = text({ ...base, series: [{ month: 9, income: 0, expense: 10 }, { month: 10, income: 100, expense: 350 }] });
    expect(out).toContain("Tento mesiac chýbalo 250 ,00 €");
    expect(out).not.toContain("% príjmov");
    expect(text({ ...base, series: [{ month: 10, income: 0, expense: 0 }] })).toContain("Tento mesiac bez príjmov");
  });

  it("shows how far over the limit a shared category is and who spent it", () => {
    const out = text({ ...base, over: [over] });
    expect(out).toContain("1 kategória");
    expect(out).toContain("Jedlo o 50,00 € viac 250,00 € z limitu 200,00 € Jana 130,00 € · Peter 120,00 €");
  });

  it("shortens the upcoming payments but keeps their total", () => {
    const upcoming = Array.from({ length: 7 }, (_, i) => ({ label: `P${i}`, amount: 10, day: i + 1 }));
    const out = text({ ...base, month: 12, upcoming });
    expect(out).toContain("V januári zaplatíš 70,00 €");
    expect(out).toContain("1. 1. P0");
    expect(out).toContain("2 ďalšie platby 20,00 €");
    expect(out).not.toContain("P5");
    expect(text({ ...base, month: 12, upcoming, family: true })).toContain("V januári zaplatíte");
  });

  it("marks paused goals", () => {
    expect(text({ ...base, goals: [{ name: "Dovolenka", saved: 300, target: 1000, paused: true }] })).toContain("Dovolenka (pozastavený) 30 % 300,00 € z 1 000,00 €");
  });

  it("carries the dark colours in a media query", () => {
    expect(renderSummaryHtml(base)).toMatch(/@media \(prefers-color-scheme:dark\)\{\.f-bg\{background:#0A0A0C!important\}/);
  });

  it("renders Slovak by default and for an unknown language", () => {
    for (const language of [undefined, null, "xx", "constructor"]) {
      const html = renderSummaryHtml({ ...base, language });
      expect(html).toContain("Príjmy");
      expect(html).toContain("Október 2026");
      expect(html).toContain('<html lang="sk">');
    }
  });

  it("renders every supported language without Slovak leftovers", () => {
    const expected: Record<string, [string, string]> = {
      cs: ["Příjmy", "Říjen 2026"], pl: ["Przychody", "Październik 2026"],
      hu: ["Bevételek", "Október 2026"], en: ["Income", "October 2026"],
    };
    for (const [language, [word, month]] of Object.entries(expected)) {
      const html = renderSummaryHtml({ ...base, language, over: [over] });
      expect(html).toContain(word);
      expect(html).toContain(month);
      expect(html).toContain(`<html lang="${language}">`);
      expect(html).not.toMatch(/Príjmy|mesiac |kategóri[ei] |platby|undefined|NaN|\$\{/);
      const t = monthlyEmailText(language);
      expect([t.monthsShort.length, t.inMonth.length]).toEqual([12, 12]);
    }
  });

  it("uses the right plural", () => {
    expect([1, 3, 5, 22].map(monthlyEmailText("sk").categories)).toEqual(["1 kategória", "3 kategórie", "5 kategórií", "22 kategórií"]);
    expect([1, 3, 12, 22].map(monthlyEmailText("pl").categories)).toEqual(["1 kategoria", "3 kategorie", "12 kategorii", "22 kategorie"]);
  });

  it("localises the subject", () => {
    expect(monthlyEmailText("en").subject("October 2026")).toBe("Finvu — Monthly summary (October 2026)");
    expect(monthlyEmailText("sk").subject("Október 2026")).toBe("Finvu — Mesačný súhrn (Október 2026)");
    expect(resolveEmailLang("pl")).toBe("pl");
    expect(resolveEmailLang("de")).toBe("sk");
  });

  it("links to the app and to the settings when URLs are given, escaped", () => {
    const url = "https://finvu.pedani.eu/#settings";
    const html = renderSummaryHtml({ ...base, language: "en", settingsUrl: url, appUrl: "https://finvu.pedani.eu/" });
    expect(html).toContain(`<a href="${url}"`);
    expect(html).toMatch(/in <a href="[^"]+"[^>]*>Settings<\/a>\./);
    expect(html).toMatch(/<a href="https:\/\/finvu\.pedani\.eu\/"[^>]*>Open Finvu<\/a>/);
    expect(renderSummaryHtml({ ...base, settingsUrl: 'https://x/"><script>' })).not.toContain("<script>");
    expect(renderSummaryHtml(base)).not.toContain("<a href");
  });
});
