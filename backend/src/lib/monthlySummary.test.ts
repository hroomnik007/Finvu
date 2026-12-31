import { describe, expect, it } from "vitest";
import { monthlyEmailText, resolveEmailLang } from "./monthlyEmailText";
import {
  monthRows, totals, savingsRate, topCategories, largestPayment, categoriesOverLimit, upcomingPayments, memberSplit,
  renderSummaryHtml, escapeHtml, type RawTx, type SummaryData,
} from "./monthlySummary";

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
    expect(topCategories(rows, new Map([["a", "Jedlo"], ["b", "Auto"]]), 2)).toEqual([
      { name: "Jedlo", amount: 80 }, { name: "Auto", amount: 70 },
    ]);
  });
  it("adds up the members' copies of the same category", () => {
    const family = monthRows([
      tx({ userId: "u1", amount: "60", categoryId: "n1" }), tx({ userId: "u2", amount: "50", categoryId: "n2" }),
      tx({ userId: "u1", amount: "80", categoryId: "b1" }),
    ], 2026, 10);
    expect(topCategories(family, new Map([["n1", "Nákupy"], ["n2", "nákupy "], ["b1", "Bývanie"]]))).toEqual([
      { name: "Nákupy", amount: 110 }, { name: "Bývanie", amount: 80 },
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
  it("lists next month's recurring expenses with the days left", () => {
    const txs = [
      tx({ amount: "650", description: JSON.stringify({ l: "Nájom", n: "", d: 5 }), date: "2026-01-05", isFixed: true }),
      tx({ amount: "20", description: JSON.stringify({ l: "Internet", n: "", d: 15 }), date: "2026-01-15", isFixed: true, endedOn: "2026-11-01" }),
      tx({ amount: "2000", type: "income", description: "Plat", date: "2026-01-10", isFixed: true }),
    ];
    const up = upcomingPayments(txs, new Date(2026, 9, 31));
    expect(up).toEqual([{ label: "Nájom", amount: 650, day: 5, inDays: 5 }]);
  });
});

describe("memberSplit + render", () => {
  const data: SummaryData = {
    year: 2026, month: 10, family: true, income: 3000, expense: 1800, prevIncome: 3000, prevExpense: 2000,
    top: [{ name: "<b>Jedlo</b>", amount: 500 }], largest: { label: "Nájom", amount: 650, date: "2026-10-05" },
    over: [{ name: "Jedlo", limit: 200, spent: 250, shared: true, split: [{ name: "Jana", amount: 130 }, { name: "Peter", amount: 120 }] }],
    upcoming: [{ label: "Nájom", amount: 650, day: 5, inDays: 5 }],
    goals: [{ name: "Dovolenka", saved: 300, target: 1000, paused: false, owner: "Peter" }],
    members: memberSplit(monthRows([tx({ userId: "u1", amount: "5" })], 2026, 10), new Map([["u1", "Peter"]])),
  };
  it("escapes user text and shows the comparison with last month", () => {
    const html = renderSummaryHtml(data);
    expect(html).toContain("&lt;b&gt;Jedlo&lt;/b&gt;");
    expect(html).not.toContain("<b>Jedlo</b>");
    expect(html).toContain("+7");
    expect(html).toContain("Dovolenka");
    expect(escapeHtml(`a"b'c`)).toBe("a&quot;b&#39;c");
  });
});

describe("labels of shared categories and paused goals", () => {
  it("are filled in, never left as a placeholder", () => {
    const html = renderSummaryHtml({
      year: 2026, month: 10, family: true, income: 1, expense: 1, prevIncome: 1, prevExpense: 1, top: [], largest: null, upcoming: [], members: [],
      over: [{ name: "Jedlo", limit: 200, spent: 250, shared: true, split: [] }],
      goals: [{ name: "Dovolenka", saved: 300, target: 1000, paused: true }],
    });
    expect(html).toContain("(spoločná)");
    expect(html).toContain("(pozastavený)");
    expect(html).not.toContain("${");
  });
});

describe("monthly e-mail language and unsubscribe link", () => {
  const base: SummaryData = {
    year: 2026, month: 10, family: false, income: 1800, expense: 800, prevIncome: 1800, prevExpense: 800,
    top: [{ name: "Food", amount: 500 }], largest: { label: "", amount: 650, date: "2026-10-05" }, over: [],
    upcoming: [{ label: "", amount: 650, day: 5, inDays: 3 }], goals: [], members: [],
  };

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
      const html = renderSummaryHtml({ ...base, language });
      expect(html).toContain(word);
      expect(html).toContain(month);
      expect(html).toContain(`<html lang="${language}">`);
      expect(html).not.toContain("Príjmy");
      expect(html).not.toContain("Zostatok");
      expect(html).not.toMatch(/undefined|NaN/);
    }
  });

  it("uses the right Slovak word for the days left", () => {
    const { inDays } = monthlyEmailText("sk");
    expect([3, 4, 5, 11].map(inDays)).toEqual(["o 3 dni", "o 4 dni", "o 5 dní", "o 11 dní"]);
  });

  it("localises the subject", () => {
    expect(monthlyEmailText("en").subject("October 2026")).toBe("Finvu — Monthly summary (October 2026)");
    expect(monthlyEmailText("sk").subject("Október 2026")).toBe("Finvu — Mesačný súhrn (Október 2026)");
    expect(resolveEmailLang("pl")).toBe("pl");
    expect(resolveEmailLang("de")).toBe("sk");
  });

  it("links the footer to the settings page when a URL is given, escaped", () => {
    const url = "https://finvu.pedani.eu/#settings";
    const html = renderSummaryHtml({ ...base, language: "en", settingsUrl: url });
    expect(html).toContain(`<a href="${url}"`);
    expect(html).toMatch(/in <a href="[^"]+"[^>]*>Settings<\/a>\./);
    expect(renderSummaryHtml({ ...base, settingsUrl: 'https://x/"><script>' })).not.toContain("<script>");
    expect(renderSummaryHtml(base)).not.toContain("<a href");
  });
});
