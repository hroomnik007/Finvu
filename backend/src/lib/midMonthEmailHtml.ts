import {
  bigAmount, card, changeText, emailPage, figures, formatEur, heading, list, lo, look, pill, progress, table, type EmailLinks,
} from "./emailLayout";
import { midMonthLabels } from "./midMonthEmailText";
import type { MidMonthSummary } from "./midMonthSummary";
import { escapeHtml, isOver } from "./monthlySummary";

export interface MidMonthData extends MidMonthSummary, EmailLinks {
  year: number;
  month: number;
  language?: string | null;
}

const SHOWN_PAYMENTS = 5;

export function renderMidMonthHtml(d: MidMonthData): string {
  const { t, shared, label } = midMonthLabels(d.language, d.month, d.year);
  const prevIdx = (d.month + 10) % 12;
  const hasPrev = d.prevIncome > 0 || d.prevExpense > 0;
  const note = (amount: number, before: number) => (hasPrev ? changeText(shared, amount, before, shared.inMonth[prevIdx]) : "");
  const cents = (n: number) => Math.round(n * 100) / 100;
  const sections: string[] = [];

  const balance = cents(d.income - d.expense);
  sections.push(card(
    lo(balance < 0 ? t.missing : t.left, 14)
    + bigAmount(Math.abs(balance), balance < 0 ? "over" : "hi")
    + figures(shared, { amount: d.income, note: note(d.income, d.prevIncome) }, { amount: d.expense, note: note(d.expense, d.prevExpense) })
    + (hasPrev ? `<div style="margin-top:12px;">${lo(t.comparedWith(t.monthsOfDay[prevIdx]), 12.5)}</div>` : ""),
  ));

  if (d.toPay.length) {
    const sum = (items: { amount: number }[]) => items.reduce((s, u) => s + u.amount, 0);
    const others = d.toPay.slice(SHOWN_PAYMENTS);
    const rows = d.toPay.slice(0, SHOWN_PAYMENTS).map((u): [string, string] => [
      `<span ${look(["lo"], "display:inline-block;width:52px;")}>${shared.day(u.day, d.month)}</span>${escapeHtml(u.label || shared.payment)}`, formatEur(u.amount),
    ]);
    if (others.length) rows.push([lo(shared.otherPayments(others.length), 15), formatEur(sum(others))]);
    if (d.toCome > 0) rows.push([t.toCome, `+${formatEur(d.toCome)}`]);
    const after = cents(balance + d.toCome - sum(d.toPay));
    rows.push([`<b>${after < 0 ? t.missingAfter : t.leftAfter}</b>`, formatEur(Math.abs(after))]);
    sections.push(card(heading(t.toPay, formatEur(sum(d.toPay))) + list(rows)));
  }

  if (d.limits.length) {
    // The three closest to their limit, and up to five when more of them are over it
    const over = d.limits.filter(isOver).length;
    const shown = d.limits.slice(0, Math.min(5, Math.max(3, over)));
    sections.push(card(
      heading(t.limits, over ? pill(t.exceeded(over), "overbg", "over") : "")
      + shown.map((c, i) => {
        const exceeded = isOver(c);
        const right = exceeded ? shared.more(formatEur(c.spent - c.limit)) : t.remaining(formatEur(c.limit - c.spent));
        return `<div style="${i ? "margin-top:14px;" : ""}">`
          + table(`<tr><td ${look(["hi"], "font-size:15px;")}>${escapeHtml(c.name)} ${lo(`· limit ${formatEur(c.limit)}`)}</td>`
            + `<td align="right" ${look([exceeded ? "over" : "hi"], `font-size:15px;font-weight:${exceeded ? 700 : 600};white-space:nowrap;padding-left:10px;`)}>${right}</td></tr>`)
          + progress((c.spent / c.limit) * 100, exceeded ? "overbar" : "out") + "</div>";
      }).join(""),
    ));
  }

  return emailPage({
    ...d, t: shared, title: label, subtitle: t.summary, sections,
    footer: { before: t.footerBeforeLink, after: t.footerAfterLink },
  });
}
