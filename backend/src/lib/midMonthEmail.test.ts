import { describe, expect, it } from "vitest";
import { renderMidMonthHtml, type MidMonthData } from "./midMonthEmailHtml";
import { midMonthLabels } from "./midMonthEmailText";
import { summarizeMidMonth } from "./midMonthSummary";
import type { RawTx } from "./monthlySummary";

const tx = (o: Partial<RawTx>): RawTx => ({
  userId: "u1", type: "expense", amount: "10", categoryId: null, description: null,
  date: "2027-01-05", isFixed: false, endedOn: null, ...o,
});
const fixed = (label: string, day: number, amount: string, o: Partial<RawTx> = {}) =>
  tx({ description: JSON.stringify({ l: label, n: "", d: day }), amount, date: "2026-06-01", isFixed: true, ...o });

describe("summarizeMidMonth", () => {
  const cat = (id: string, userId: string, name: string, limit: number, shared = false) => ({ id, userId, name, type: "expense", limit, shared });
  const run = (txs: RawTx[], categories = [] as ReturnType<typeof cat>[], month = 1, year = 2027) =>
    summarizeMidMonth({ userId: "u1", txs: [...txs].sort((a, b) => a.date.localeCompare(b.date)), categories, userNames: new Map(), year, month });

  it("counts the 1st to the 15th and compares it with the same days before, across the new year", () => {
    const s = run([
      tx({ amount: "40", date: "2027-01-15" }), tx({ amount: "99", date: "2027-01-16" }),
      tx({ amount: "30", date: "2026-12-15" }), tx({ amount: "77", date: "2026-12-16" }),
      tx({ type: "income", description: "Plat", amount: "1500", date: "2026-06-10", isFixed: true }),
      fixed("Nájom", 5, "600"), tx({ userId: "u2", amount: "500" }),
    ]);
    expect(s).toMatchObject({ income: 1500, expense: 640, prevIncome: 1500, prevExpense: 630 });
  });

  it("lists what is still to pay and to come by the end of the month", () => {
    const s = run([
      fixed("Nájom", 5, "600"), fixed("Telefón", 20, "19.5"), fixed("Elektrina", 18, "62"), fixed("Koniec", 31, "5"),
      fixed("Zrušené", 25, "9", { endedOn: "2027-01-01" }), fixed("Cudzie", 25, "9", { userId: "u2" }),
      tx({ amount: "12", description: "Lístky", date: "2027-02-20" }),
      tx({ type: "income", description: "Prídavky", amount: "60", date: "2026-06-22", isFixed: true }),
    ], [], 2);
    expect(s.toPay).toEqual([
      { label: "Elektrina", amount: 62, day: 18 }, { label: "Telefón", amount: 19.5, day: 20 },
      { label: "Lístky", amount: 12, day: 20 }, { label: "Koniec", amount: 5, day: 28 },
    ]);
    expect(s.toCome).toBe(60);
  });

  it("measures shared limits on the family's spending, own ones on the user's, so far only", () => {
    const s = run([
      tx({ amount: "60", categoryId: "a1" }), tx({ userId: "u2", amount: "50", categoryId: "a2" }),
      tx({ userId: "u2", amount: "500", categoryId: "a2", date: "2027-01-20" }), tx({ amount: "20", categoryId: "b1" }),
    ], [cat("a1", "u1", "Nákupy", 100, true), cat("a2", "u2", "nákupy", 100, true), cat("b1", "u1", "Zábava", 50), cat("c1", "u1", "Nič", 50)]);
    expect(s.limits.map((l) => [l.name, l.spent])).toEqual([["Nákupy", 110], ["Zábava", 20]]);
  });
});

describe("mid-month e-mail", () => {
  const data: MidMonthData = {
    year: 2027, month: 1, income: 1630, expense: 989.7, prevIncome: 1630, prevExpense: 1073.9,
    toPay: [{ label: "Elektrina", amount: 62, day: 18 }, { label: "Telefón", amount: 32.49, day: 20 }], toCome: 0,
    limits: [
      { name: "Reštaurácie", limit: 100, spent: 108.4, shared: false, split: [] }, { name: "Nákupy", limit: 150, spent: 124, shared: false, split: [] },
    ],
  };
  const text = (d: MidMonthData) => renderMidMonthHtml(d).replace(/<style>.*?<\/style>/s, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

  it("shows the balance, the comparison, what is left to pay and the limits", () => {
    const out = text(data);
    for (const s of [
      "1. – 15. januára 2027", "Zatiaľ zostalo 640 ,30 €", "1 630,00 € ako v decembri", "989,70 € o 84,20 € menej", "Porovnané s 1. – 15. decembra",
      "Do konca mesiaca zaplatíš 94,49 €", "18. 1. Elektrina 62,00 €", "Potom zostane 545,81 €",
      "1 prekročený", "Reštaurácie · limit 100,00 € o 8,40 € viac", "Nákupy · limit 150,00 € zostáva 26,00 €",
    ]) expect(out).toContain(s);
    expect(out).not.toContain("Ešte príde");
  });

  it("counts income still to come, and says when money will be missing", () => {
    expect(text({ ...data, toCome: 100 })).toMatch(/Ešte príde \+100,00 € Potom zostane 645,81 €/);
    const short = text({ ...data, income: 0 });
    expect(short).toContain("Zatiaľ chýba 989 ,70 €");
    expect(short).toContain("Potom bude chýbať 1 084,19 €");
  });

  it("leaves out what there is nothing to say about", () => {
    const out = text({ ...data, prevIncome: 0, prevExpense: 0, toPay: [], limits: [] });
    expect(out).not.toMatch(/decembr|Do konca|Limity|menej|viac/);
  });

  it("escapes user text", () => {
    const html = renderMidMonthHtml({ ...data, toPay: [{ label: "<i>x</i>", amount: 1, day: 20 }], limits: [{ ...data.limits[0], name: "<u>y</u>" }] });
    expect(html).not.toMatch(/<[iu]>/);
  });

  it("falls back to Slovak and renders each supported language", () => {
    for (const language of [undefined, null, "xx", "constructor"]) expect(renderMidMonthHtml({ ...data, language })).toContain('<html lang="sk">');
    const expected: Record<string, string[]> = {
      cs: ["1. – 15. ledna 2027", "Příjmy", "1 překročený"], pl: ["1–15 stycznia 2027", "Przychody", "1 przekroczony"],
      hu: ["2027. január 1–15.", "Bevételek", "1 túllépve"], en: ["1–15 January 2027", "Income", "1 exceeded"],
    };
    for (const [language, words] of Object.entries(expected)) {
      const out = text({ ...data, language, toCome: 5 });
      for (const w of words) expect(out).toContain(w);
      expect(out).not.toMatch(/Príjmy|Zatiaľ|Ešte|zostáva|undefined|NaN|\$\{/);
      expect(midMonthLabels(language, 1, 2027).t.monthsOfDay).toHaveLength(12);
    }
    expect(midMonthLabels("sk", 1, 2027).subject).toBe("Finvu — Súhrn v polovici mesiaca (1. – 15. januára 2027)");
  });

  it("links to the app and to the settings only when URLs are given, escaped", () => {
    const html = renderMidMonthHtml({ ...data, language: "en", appUrl: "https://finvu.pedani.eu/", settingsUrl: "https://finvu.pedani.eu/#settings" });
    expect(html).toMatch(/summary in <a href="https:\/\/finvu\.pedani\.eu\/#settings"[^>]*>Settings<\/a>\./);
    expect(html).toMatch(/<a href="https:\/\/finvu\.pedani\.eu\/"[^>]*>Open Finvu<\/a>/);
    expect(renderMidMonthHtml({ ...data, settingsUrl: 'https://x/"><script>' })).not.toContain("<script>");
    expect(renderMidMonthHtml(data)).not.toContain("<a href");
  });
});
