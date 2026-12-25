import { describe, expect, it } from "vitest";
import {
  activeSeriesTotal,
  cumulativeBalanceFromRows,
  fixedDayOfMonth,
  hasRunningSeries,
  occursInMonth,
  recurrenceOf,
  isActiveInMonth,
  isFixedDue,
  recurringTotalsForMonth,
  type FixedRow,
} from "./recurring";

// 15 Oct 2026, local noon — the "today" every test is evaluated against.
const TODAY = new Date(2026, 9, 15, 12);
const idx = (year: number, month: number) => year * 12 + (month - 1);

const row = (over: Partial<FixedRow>): FixedRow => ({
  userId: "u1",
  type: "expense",
  description: "Nájom",
  amount: "650",
  date: "2026-01-05",
  ...over,
});

describe("fixedDayOfMonth", () => {
  it("uses the due day stored in the JSON description", () => {
    expect(fixedDayOfMonth(JSON.stringify({ l: "Nájom", n: "", d: 20 }), "2026-01-05")).toBe(20);
  });
  it("falls back to the day of the row's own date for plain text", () => {
    expect(fixedDayOfMonth("Nájom", "2026-01-05")).toBe(5);
    expect(fixedDayOfMonth(null, "2026-03-31")).toBe(31);
  });
  it("ignores JSON without a numeric day", () => {
    expect(fixedDayOfMonth(JSON.stringify({ l: "x" }), "2026-02-09")).toBe(9);
  });
});

describe("isFixedDue", () => {
  it("counts past months in full and future months not at all", () => {
    expect(isFixedDue(31, 2026, 9, TODAY)).toBe(true);
    expect(isFixedDue(1, 2025, 12, TODAY)).toBe(true);
    expect(isFixedDue(1, 2026, 11, TODAY)).toBe(false);
    expect(isFixedDue(1, 2027, 1, TODAY)).toBe(false);
  });
  it("in the current month compares the due day with today", () => {
    expect(isFixedDue(14, 2026, 10, TODAY)).toBe(true);
    expect(isFixedDue(15, 2026, 10, TODAY)).toBe(true);
    expect(isFixedDue(16, 2026, 10, TODAY)).toBe(false);
  });
  it("moves the 29th–31st to the last day of a shorter month", () => {
    expect(isFixedDue(31, 2026, 2, new Date(2026, 1, 27))).toBe(false);
    expect(isFixedDue(31, 2026, 2, new Date(2026, 1, 28))).toBe(true);
    expect(isFixedDue(31, 2026, 4, new Date(2026, 3, 30))).toBe(true);
    expect(isFixedDue(31, 2026, 5, new Date(2026, 4, 30))).toBe(false);
  });
});

describe("recurringTotalsForMonth", () => {
  it("uses the latest occurrence of a series, not the sum of all rows", () => {
    const rows = [row({ amount: "600", date: "2026-01-05" }), row({ amount: "650", date: "2026-06-05" })];
    expect(recurringTotalsForMonth(rows, 2026, 9, TODAY)).toEqual({ income: 0, expense: 650 });
  });
  it("counts a recurring income from its payday and an expense from its due day", () => {
    const rows = [
      row({ type: "income", description: "Plat", amount: "1500", date: "2026-09-10" }),
      row({ type: "income", description: "Brigáda", amount: "200", date: "2026-09-28" }),
      row({ description: "Netflix", amount: "10", date: "2026-01-01" }),
      row({ description: "Poistenie", amount: "50", date: "2026-01-20" }),
    ];
    // 15 Oct: Plat (10th) and Netflix (1st) have arrived, Brigáda (28th) and Poistenie (20th) not yet
    expect(recurringTotalsForMonth(rows, 2026, 10, TODAY)).toEqual({ income: 1500, expense: 10 });
    // A finished month counts everything, a future one nothing
    expect(recurringTotalsForMonth(rows, 2026, 9, TODAY)).toEqual({ income: 1700, expense: 60 });
    expect(recurringTotalsForMonth(rows, 2026, 11, TODAY)).toEqual({ income: 0, expense: 0 });
  });
  it("keeps the same description of two users apart", () => {
    const rows = [row({ userId: "u1", amount: "100" }), row({ userId: "u2", amount: "200" })];
    expect(recurringTotalsForMonth(rows, 2026, 9, TODAY).expense).toBe(300);
  });
  it("is empty without rows", () => {
    expect(recurringTotalsForMonth([], 2026, 10, TODAY)).toEqual({ income: 0, expense: 0 });
  });
});

describe("cumulativeBalanceFromRows", () => {
  it("counts a recurring expense in every month, not only the month it was entered", () => {
    // Rent entered once in January; balance up to March must carry it 3 times.
    const rent = row({ amount: "650", date: "2026-01-05" });
    expect(cumulativeBalanceFromRows(new Map(), [rent], idx(2026, 1), idx(2026, 3), TODAY)).toBe(-1950);
  });

  it("adds one-off rows in the month they are dated", () => {
    const oneOff = new Map([
      ["2026-01", { income: 1000, expense: 200 }],
      ["2026-02", { income: 0, expense: 50 }],
    ]);
    expect(cumulativeBalanceFromRows(oneOff, [], idx(2026, 1), idx(2026, 2), TODAY)).toBe(750);
  });

  it("combines recurring income and expenses with one-off rows", () => {
    const rows = [
      row({ type: "income", description: "Plat", amount: "2000", date: "2026-01-01" }),
      row({ description: "Nájom", amount: "650", date: "2026-01-01" }),
    ];
    const oneOff = new Map([["2026-02", { income: 0, expense: 100 }]]);
    // Jan: 2000-650, Feb: 2000-650-100
    expect(cumulativeBalanceFromRows(oneOff, rows, idx(2026, 1), idx(2026, 2), TODAY)).toBe(2600);
  });

  it("starts a recurring row at its own month, not before", () => {
    const rent = row({ amount: "650", date: "2026-03-05" });
    expect(cumulativeBalanceFromRows(new Map(), [rent], idx(2026, 1), idx(2026, 4), TODAY)).toBe(-1300);
  });

  it("does not count a recurring expense in the current month before it falls due", () => {
    const late = row({ description: "Poistenie", amount: "50", date: "2026-01-20" });
    // Jan..Sep fully past (9 x 50) + Oct (due day 20 > 15) not yet
    expect(cumulativeBalanceFromRows(new Map(), [late], idx(2026, 1), idx(2026, 10), TODAY)).toBe(-450);
  });

  it("picks up a price change from the latest occurrence onwards", () => {
    const rows = [row({ amount: "600", date: "2026-01-05" }), row({ amount: "700", date: "2026-03-05" })];
    // Jan 600 + Feb 600 + Mar 700
    expect(cumulativeBalanceFromRows(new Map(), rows, idx(2026, 1), idx(2026, 3), TODAY)).toBe(-1900);
  });

  it("is zero when the range is empty", () => {
    expect(cumulativeBalanceFromRows(new Map(), [row({})], idx(2026, 5), idx(2026, 4), TODAY)).toBe(0);
  });

  it("rounds to cents", () => {
    const oneOff = new Map([["2026-01", { income: 0.1, expense: 0 }], ["2026-02", { income: 0.2, expense: 0 }]]);
    expect(cumulativeBalanceFromRows(oneOff, [], idx(2026, 1), idx(2026, 2), TODAY)).toBe(0.3);
  });
});

describe("price change and end of a recurring series", () => {
  // Rent 650 until Aug 2026, 700 from September (a later row of the same series)
  const rent = [row({ date: "2026-01-05" }), row({ date: "2026-09-01", amount: "700" })];

  it("keeps the old price for months before the change", () => {
    expect(recurringTotalsForMonth(rent.filter((r) => r.date < "2026-08-01"), 2026, 7, TODAY).expense).toBe(650);
  });

  it("uses the new price from the month of the change", () => {
    expect(recurringTotalsForMonth(rent, 2026, 9, TODAY).expense).toBe(700);
  });

  it("isActiveInMonth: a series that ended on 1 Oct 2026 still counts in September but not October", () => {
    expect(isActiveInMonth("2026-10-01", 2026, 9)).toBe(true);
    expect(isActiveInMonth("2026-10-01", 2026, 10)).toBe(false);
    expect(isActiveInMonth("2026-10-01", 2027, 1)).toBe(false);
    expect(isActiveInMonth(null, 2030, 1)).toBe(true);
  });

  it("an ended series no longer counts towards the monthly total", () => {
    const ended = [row({ date: "2026-01-05", endedOn: "2026-09-01" })];
    expect(recurringTotalsForMonth(ended, 2026, 8, TODAY).expense).toBe(650);
    expect(recurringTotalsForMonth(ended, 2026, 9, TODAY).expense).toBe(0);
  });

  it("the cumulative balance follows price changes and stops at the end", () => {
    // Jan..Dec: 650 for Jan-Aug (8 months), 700 for Sep-Oct (2 months, Oct due day 5 passed), nothing after
    const balance = cumulativeBalanceFromRows(new Map(), [...rent, ], idx(2026, 1), idx(2026, 10), TODAY);
    expect(balance).toBe(-(650 * 8 + 700 * 2));
    const ended = [row({ date: "2026-01-05", endedOn: "2026-04-01" })];
    expect(cumulativeBalanceFromRows(new Map(), ended, idx(2026, 1), idx(2026, 10), TODAY)).toBe(-(650 * 3));
  });
});

describe("activeSeriesTotal", () => {
  it("counts each series once through its latest row, regardless of due day", () => {
    const rows = [
      row({ date: "2026-01-05", amount: "300" }),
      row({ date: "2026-09-01", amount: "320" }),
      row({ userId: "u2", date: "2026-02-10", amount: "251.25" }),
      row({ description: "Energie", date: "2026-03-01", amount: "80" }),
    ];
    expect(activeSeriesTotal(rows, 2026, 10)).toBe(320 + 251.25 + 80);
    expect(activeSeriesTotal(rows, 2026, 8)).toBe(300 + 251.25 + 80);
  });

  it("ignores rows dated after the month and series that have ended", () => {
    const rows = [
      row({ date: "2026-01-05", amount: "300", endedOn: "2026-11-01" }),
      row({ description: "Poistenie", date: "2026-12-01", amount: "50" }),
    ];
    expect(activeSeriesTotal(rows, 2026, 10)).toBe(300);
    expect(activeSeriesTotal(rows, 2026, 11)).toBe(0);
  });
});

describe("cumulativeBalanceFromRows with tracking starts", () => {
  it("counts a recurring row dated before the user's start only from the start month on", () => {
    const babka = row({ type: "income", description: "Babka", amount: "200", date: "2026-01-05" });
    const starts = new Map([["u1", "2026-04"]]);
    expect(cumulativeBalanceFromRows(new Map(), [babka], idx(2026, 1), idx(2026, 3), TODAY, starts)).toBe(0);
    expect(cumulativeBalanceFromRows(new Map(), [babka], idx(2026, 1), idx(2026, 6), TODAY, starts)).toBe(600);
  });

  it("applies each member's own start", () => {
    const rows = [
      row({ userId: "a", type: "income", description: "Plat", amount: "1000", date: "2026-01-01" }),
      row({ userId: "b", description: "Nájom", amount: "100", date: "2026-01-01" }),
    ];
    const starts = new Map([["a", "2026-03"], ["b", "2026-02"]]);
    // a: Mar+Apr = 2000; b: Feb..Apr = −300
    expect(cumulativeBalanceFromRows(new Map(), rows, idx(2026, 1), idx(2026, 4), TODAY, starts)).toBe(1700);
  });
});

describe("quarterly and yearly fixed expenses", () => {
  const yearly = JSON.stringify({ l: "Poistka", n: "", d: 10, p: 12, m: 3 });
  const quarterly = JSON.stringify({ l: "Daň", n: "", d: 5, p: 3, m: 2 });

  it("reads the recurrence from the description; anything else is monthly", () => {
    expect(recurrenceOf(yearly)).toEqual({ every: 12, anchorMonth: 3 });
    expect(recurrenceOf(JSON.stringify({ l: "Nájom", n: "", d: 1 }))).toBeNull();
    expect(recurrenceOf(JSON.stringify({ l: "X", d: 1, p: 6, m: 1 }))).toBeNull();
    expect(recurrenceOf("Výplata")).toBeNull();
    expect(recurrenceOf(null)).toBeNull();
  });

  it("charges only in its own months", () => {
    expect([1, 2, 3, 4, 12].map((m) => occursInMonth(yearly, m))).toEqual([false, false, true, false, false]);
    // every third month from February: Feb, May, Aug, Nov
    expect([1, 2, 3, 4, 5, 8, 11, 12].map((m) => occursInMonth(quarterly, m))).toEqual([false, true, false, false, true, true, true, false]);
    expect(occursInMonth("Nájom", 7)).toBe(true);
  });

  it("counts in full in the month it is paid and not in between", () => {
    const rows = [
      row({ description: yearly, amount: "600", date: "2025-03-10" }),
      row({ description: quarterly, amount: "90", date: "2025-02-05" }),
      row({ description: "Nájom", amount: "650", date: "2025-01-01" }),
    ];
    // TODAY is 15 Oct 2026: finished months count everything that occurs in them
    expect(recurringTotalsForMonth(rows, 2026, 3, TODAY)).toEqual({ income: 0, expense: 1250 });
    expect(recurringTotalsForMonth(rows, 2026, 5, TODAY)).toEqual({ income: 0, expense: 740 });
    expect(recurringTotalsForMonth(rows, 2026, 4, TODAY)).toEqual({ income: 0, expense: 650 });
    expect(activeSeriesTotal(rows, 2026, 3)).toBe(1250);
    expect(activeSeriesTotal(rows, 2026, 4)).toBe(650);
    // A yearly item is still "running" in the months it is not charged
    expect(hasRunningSeries([rows[0]], 2026, 4)).toBe(true);
    expect(activeSeriesTotal([rows[0]], 2026, 4)).toBe(0);
  });

  it("adds up the same way in the cumulative balance", () => {
    const rows = [row({ description: yearly, amount: "600", date: "2026-01-10" }), row({ description: quarterly, amount: "90", date: "2026-01-05" })];
    // Jan–Sep 2026: Poistka once (March), Daň in Feb, May, Aug
    expect(cumulativeBalanceFromRows(new Map(), rows, idx(2026, 1), idx(2026, 9), TODAY)).toBe(-(600 + 3 * 90));
  });
});

// The balance is computed per row (amount × charged months); this is the plain
// month-by-month definition it has to agree with.
describe("cumulativeBalanceFromRows equals the month-by-month sum", () => {
  it("for random series, prices, ends, periods and tracking starts", () => {
    let seed = 7;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    const pad = (n: number) => String(n).padStart(2, "0");
    for (let round = 0; round < 300; round++) {
      const starts = new Map([["a", `2024-${pad(1 + rnd(12))}`], ["b", `2025-${pad(1 + rnd(12))}`]]);
      const rows = Array.from({ length: 1 + rnd(12) }, () => {
        const income = rnd(3) === 0;
        const every = [1, 3, 12][rnd(3)];
        return {
          userId: ["a", "b"][rnd(2)], type: income ? "income" : "expense",
          description: income ? `Plat ${rnd(2)}` : JSON.stringify({ l: `x${rnd(2)}`, d: 1 + rnd(31), ...(every > 1 ? { p: every, m: 1 + rnd(2) } : {}) }),
          amount: `${1 + rnd(500)}.${pad(rnd(100))}`,
          date: `${2023 + rnd(4)}-${pad(1 + rnd(12))}-${pad(1 + rnd(28))}`,
          endedOn: rnd(4) === 0 ? `${2025 + rnd(2)}-${pad(1 + rnd(12))}-01` : null,
        };
      }).sort((x, y) => x.date.localeCompare(y.date));
      const first = 2024 * 12 + rnd(12);
      const target = first + rnd(40);
      const today = new Date(2026, rnd(12), 1 + rnd(28));
      let expected = 0;
      for (let idx = first; idx <= target; idx++) {
        const y = Math.floor(idx / 12), m = (idx % 12) + 1;
        const end = m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`;
        const tracked = rows.filter((r) => r.date < end && `${y}-${pad(m)}` >= starts.get(r.userId)!);
        const t = recurringTotalsForMonth(tracked, y, m, today);
        expected += t.income - t.expense;
      }
      expect(cumulativeBalanceFromRows(new Map(), rows, first, target, today, starts)).toBeCloseTo(expected, 2);
    }
  });
});
