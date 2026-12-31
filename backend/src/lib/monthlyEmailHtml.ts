import { bigAmount, card, changeText, emailPage, figures, formatEur, heading, list, lo, look, pair, pill, progress, table, type Color, type EmailLinks } from "./emailLayout";
import { monthlyEmailText } from "./monthlyEmailText";
import {
  escapeHtml, savingsRate,
  type CategorySpend, type MemberSplit, type CategoryLimit, type SummaryGoal, type UpcomingPayment,
} from "./monthlySummary";

export interface SummaryData extends EmailLinks {
  year: number;
  month: number;
  family: boolean;
  /** Income and expenses per month, oldest first; the last one is the month reported. */
  series: { month: number; income: number; expense: number }[];
  top: CategorySpend[];
  /** The categories that did not make it into `top`. */
  rest: { count: number; amount: number };
  largest: { label: string; amount: number } | null;
  over: CategoryLimit[];
  upcoming: UpcomingPayment[];
  goals: SummaryGoal[];
  members: MemberSplit[];
  // Language of the text (users.language); unknown or missing renders Slovak.
  language?: string | null;
}

const BAR_HEIGHT = 80;

export function renderSummaryHtml(d: SummaryData): string {
  const t = monthlyEmailText(d.language);
  const now = d.series[d.series.length - 1];
  const prev = d.series[d.series.length - 2];
  const hasPrev = !!prev && (prev.income > 0 || prev.expense > 0);
  const inPrev = t.inMonth[(d.month + 10) % 12];
  const next = (d.month % 12) + 1;

  // "o 46,20 € viac", compared with the month before; nothing to say without one
  const change = (amount: number, before: number) => (hasPrev ? changeText(t, amount, before, inPrev) : "");

  const sections: string[] = [];

  // What was left, the last months in bars, income and expenses
  const balance = Math.round((now.income - now.expense) * 100) / 100;
  const pct = (v: number) => `${Math.round(v * 100)}`.replace("-", "−") + "\u00a0%";
  const rate = savingsRate(now.income, now.expense);
  const prevRate = prev ? savingsRate(prev.income, prev.expense) : null;
  let rateLine = "";
  if (rate === null) rateLine = lo(t.noIncome);
  else if (rate >= 0) {
    rateLine = pill(t.ofIncome(pct(rate)), "goodbg", "good")
      + (prevRate !== null ? lo(`&nbsp; ${inPrev} ${pct(prevRate)}`) : "");
  }

  const started = d.series.findIndex((m) => m.income > 0 || m.expense > 0);
  const charted = started < 0 ? [] : d.series.slice(started);
  let chart = "";
  if (charted.length > 1) {
    const max = Math.max(...charted.flatMap((m) => [m.income, m.expense]));
    const bar = (v: number, color: Color) =>
      `<td valign="bottom" style="padding:0 1.5px;"><div ${look([color], `width:13px;height:${v > 0 ? Math.max(2, Math.round((v / max) * BAR_HEIGHT)) : 0}px;border-radius:5px 5px 0 0;font-size:0;line-height:0;`)}></div></td>`;
    chart = table(
      `<tr>${charted.map((m) => `<td align="center" valign="bottom" style="height:${BAR_HEIGHT}px;"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>${bar(m.income, "in")}${bar(m.expense, "out")}</tr></table></td>`).join("")}</tr>`
      + `<tr>${charted.map((m, i) => `<td align="center" style="padding-top:8px;">${i === charted.length - 1 ? pill(t.monthsShort[m.month - 1], "fill", "onfill") : lo(t.monthsShort[m.month - 1])}</td>`).join("")}</tr>`,
      "table-layout:fixed;margin-top:18px;",
    );
  }
  sections.push(card(
    lo(balance < 0 ? t.missing : t.left, 14)
    + bigAmount(Math.abs(balance), balance < 0 ? "over" : "hi")
    + rateLine + chart
    + figures(
      t,
      { amount: now.income, note: change(now.income, prev?.income ?? 0) },
      { amount: now.expense, note: change(now.expense, prev?.expense ?? 0) },
    ),
  ));

  if (d.over.length) {
    sections.push(card(
      heading(t.overLimit, pill(t.categories(d.over.length), "overbg", "over"))
      + d.over.map((o, i) => `<div ${look(["overbg", "hi"], `border-radius:16px;padding:13px 15px;font-size:13px;${i ? "margin-top:8px;" : ""}`)}>`
        + table(`<tr><td ${look(["hi"], "font-size:15px;font-weight:600;")}>${escapeHtml(o.name)}</td><td align="right" ${look(["over"], "font-size:15px;font-weight:700;white-space:nowrap;padding-left:10px;")}>${t.more(formatEur(o.spent - o.limit))}</td></tr>`)
        + `<div style="margin-top:4px;">${t.ofLimit(formatEur(o.spent), formatEur(o.limit))}</div>`
        + (o.split.length ? `<div style="margin-top:2px;">${lo(o.split.map((s) => `${escapeHtml(s.name)} ${formatEur(s.amount)}`).join(" · "))}</div>` : "")
        + "</div>").join(""),
    ));
  }

  if (d.top.length) {
    const max = d.top[0].amount;
    const extra: [string, string][] = [];
    if (d.rest.count) extra.push([t.otherCategories(d.rest.count), formatEur(d.rest.amount)]);
    if (d.largest) extra.push([`${t.largest} ${lo(`· ${escapeHtml(d.largest.label || t.noDescription)}`)}`, formatEur(d.largest.amount)]);
    sections.push(card(
      heading(t.topCategories)
      + d.top.map((c) => {
        const diff = change(c.amount, c.prev);
        return `<div style="margin-bottom:14px;">${table(pair(`${escapeHtml(c.name)}${diff ? ` ${lo(`· ${diff}`)}` : ""}`, formatEur(c.amount), ""))}${progress(max > 0 ? (c.amount / max) * 100 : 0, "out")}</div>`;
      }).join("")
      + (extra.length ? list(extra) : ""),
    ));
  }

  if (d.family && d.members.length > 1) {
    const cell = (s: string, i: number) =>
      `<td ${i ? 'align="right"' : ""} ${look(["hi"], `padding-top:9px;font-size:15px;${i ? "font-weight:600;white-space:nowrap;" : ""}`)}>${s}</td>`;
    sections.push(card(
      heading(t.byMember)
      + table(`<tr><td></td><td align="right">${lo(t.income)}</td><td align="right">${lo(t.expense)}</td></tr>`
        + d.members.map((m) => `<tr>${[escapeHtml(m.name), formatEur(m.income), formatEur(m.expense)].map(cell).join("")}</tr>`).join("")),
    ));
  }

  if (d.upcoming.length) {
    const sum = (items: UpcomingPayment[]) => formatEur(items.reduce((s, u) => s + u.amount, 0));
    const shown = d.upcoming.slice(0, 5);
    const others = d.upcoming.slice(5);
    const rows = shown.map((u): [string, string] => [
      `<span ${look(["lo"], "display:inline-block;width:52px;")}>${t.day(u.day, next)}</span>${escapeHtml(u.label || t.payment)}`, formatEur(u.amount),
    ]);
    if (others.length) rows.push([lo(t.otherPayments(others.length), 15), sum(others)]);
    sections.push(card(heading(t.upcoming(t.inMonth[next - 1], d.family), sum(d.upcoming)) + list(rows)));
  }

  if (d.goals.length) {
    sections.push(card(
      heading(t.goals)
      + d.goals.map((g, i) => {
        const p = g.target > 0 ? Math.min(100, Math.round((g.saved / g.target) * 100)) : 0;
        const note = [g.owner ? `· ${escapeHtml(g.owner)}` : "", g.paused ? t.paused : ""].filter(Boolean).join(" ");
        return `<div style="${i ? "margin-top:16px;" : ""}">${table(pair(`${escapeHtml(g.name)}${note ? ` ${lo(note)}` : ""}`, `${p}\u00a0%`, ""))}${progress(p, "save")}`
          + `<div style="margin-top:6px;">${lo(t.ofTarget(formatEur(g.saved), formatEur(g.target)))}</div></div>`;
      }).join(""),
    ));
  }

  return emailPage({
    ...d, t, sections,
    title: `${t.months[d.month - 1]} ${d.year}`,
    subtitle: d.family ? t.summaryFamily : t.summary,
    footer: { before: t.footerBeforeLink, after: t.footerAfterLink },
  });
}
