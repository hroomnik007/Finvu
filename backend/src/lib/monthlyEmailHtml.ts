import { monthlyEmailText, resolveEmailLang } from "./monthlyEmailText";
import {
  escapeHtml, savingsRate,
  type CategorySpend, type MemberSplit, type OverLimit, type SummaryGoal, type UpcomingPayment,
} from "./monthlySummary";

export interface SummaryData {
  year: number;
  month: number;
  family: boolean;
  /** Income and expenses per month, oldest first; the last one is the month reported. */
  series: { month: number; income: number; expense: number }[];
  top: CategorySpend[];
  /** The categories that did not make it into `top`. */
  rest: { count: number; amount: number };
  largest: { label: string; amount: number } | null;
  over: OverLimit[];
  upcoming: UpcomingPayment[];
  goals: SummaryGoal[];
  members: MemberSplit[];
  // Language of the text (users.language); unknown or missing renders Slovak.
  language?: string | null;
  // Targets of the "open" button and of the footer link; left out when absent.
  appUrl?: string;
  settingsUrl?: string;
}

// The app's colours (finance-tracker/src/index.css), light and dark. The light ones
// are inline, so every mail client shows them; the dark ones replace them through a
// media query where the client supports it.
const COLORS = {
  bg: { css: "background", light: "#EFE8DA", dark: "#0A0A0C" },
  card: { css: "background", light: "#FBF7EE", dark: "#17171B" },
  track: { css: "background", light: "#E2D9C7", dark: "#2F2F37" },
  in: { css: "background", light: "#007050", dark: "#33A67B" },
  out: { css: "background", light: "#E8714A", dark: "#E8714A" },
  save: { css: "background", light: "#3B82F6", dark: "#3B82F6" },
  fill: { css: "background", light: "#1C1915", dark: "#F4F4F6" },
  goodbg: { css: "background", light: "#DCEBDD", dark: "#19332A" },
  overbg: { css: "background", light: "#F6DAD3", dark: "#3A2222" },
  hi: { css: "color", light: "#1C1915", dark: "#F4F4F6" },
  lo: { css: "color", light: "#5F5749", dark: "#A4A4B0" },
  onfill: { css: "color", light: "#FBF7EE", dark: "#131316" },
  good: { css: "color", light: "#0A6348", dark: "#7FE0B8" },
  over: { css: "color", light: "#B91C1C", dark: "#FF8F86" },
  line: { css: "border-color", light: "#E6DECD", dark: "#2A2A31" },
} as const;
type Color = keyof typeof COLORS;

const DARK_CSS = Object.entries(COLORS).map(([k, c]) => `.f-${k}{${c.css}:${c.dark}!important}`).join("");

// class + style attributes with the given colours
function look(colors: Color[], css = ""): string {
  const inline = colors.map((k) => `${COLORS[k].css}:${COLORS[k].light};`).join("");
  return `class="${colors.map((k) => `f-${k}`).join(" ")}" style="${css}${inline}"`;
}

const table = (rows: string, css = "") =>
  `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;${css}">${rows}</table>`;
const card = (content: string) =>
  `<div ${look(["card"], "border-radius:22px;padding:20px;margin-bottom:12px;")}>${content}</div>`;
const lo = (s: string, size = 13) => `<span ${look(["lo"], `font-size:${size}px;font-weight:400;`)}>${s}</span>`;
const pill = (s: string, bg: Color, fg: Color) =>
  `<span ${look([bg, fg], "display:inline-block;font-size:12.5px;font-weight:600;border-radius:99px;padding:4px 10px;white-space:nowrap;")}>${s}</span>`;
const heading = (s: string, right = "") =>
  table(`<tr><td ${look(["hi"], "font-size:16px;font-weight:700;")}>${s}</td><td align="right" ${look(["hi"], "font-size:16px;font-weight:700;white-space:nowrap;")}>${right}</td></tr>`, "margin-bottom:10px;");
const pair = (left: string, right: string, css: string, colors: Color[] = ["hi"]) =>
  `<tr><td ${look(colors, `${css}font-size:15px;`)}>${left}</td><td align="right" ${look(colors, `${css}font-size:15px;font-weight:600;white-space:nowrap;padding-left:10px;`)}>${right}</td></tr>`;
// Rows with a hairline between them
const list = (rows: [string, string][], css = "") =>
  table(rows.map(([l, r], i) => pair(l, r, `padding:9px 0;${i ? "border-top:1px solid;" : ""}`, i ? ["hi", "line"] : ["hi"])).join(""), css);
const progress = (pct: number, color: Color) => {
  const width = Math.max(0, Math.min(100, Math.round(pct)));
  return `<div ${look(["track"], "border-radius:8px;height:8px;margin-top:7px;")}>${width ? `<div ${look([color], `border-radius:8px;height:8px;width:${width}%;`)}></div>` : ""}</div>`;
};

export function formatEur(n: number): string {
  const [int, dec] = Math.abs(n).toFixed(2).split(".");
  return `${n < 0 ? "−" : ""}${int.replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0")},${dec}\u00a0€`;
}

const LOGO = (() => {
  const bar = (height: number, color: string) =>
    `<td valign="bottom" style="padding:0 1.5px;"><div style="width:5px;height:${height}px;border-radius:3px;background:${color};font-size:0;line-height:0;"></div></td>`;
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="background:#111113;border-radius:11px;width:38px;height:38px;"><tr><td align="center" valign="middle"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>${bar(9, "#7B7B7D")}${bar(14, "#FFFFFF")}${bar(20, "#34D399")}</tr></table></td></tr></table>`;
})();

const BAR_HEIGHT = 80;

export function renderSummaryHtml(d: SummaryData): string {
  const t = monthlyEmailText(d.language);
  const now = d.series[d.series.length - 1];
  const prev = d.series[d.series.length - 2];
  const hasPrev = !!prev && (prev.income > 0 || prev.expense > 0);
  const inPrev = t.inMonth[(d.month + 10) % 12];
  const next = (d.month % 12) + 1;

  // "o 46,20 € viac", compared with the month before; nothing to say without one
  const change = (amount: number, before: number): string => {
    if (!hasPrev) return "";
    const diff = Math.round((amount - before) * 100) / 100;
    if (diff === 0) return t.same(inPrev);
    if (before === 0) return t.nothing(inPrev);
    return diff > 0 ? t.more(formatEur(diff)) : t.less(formatEur(-diff));
  };

  const sections: string[] = [];

  // What was left, the last months in bars, income and expenses
  const balance = Math.round((now.income - now.expense) * 100) / 100;
  const [whole, cents] = formatEur(Math.abs(balance)).split(",");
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
  const figure = (color: Color, label: string, amount: number, before: number) =>
    `<td width="50%" valign="top" ${look(["hi", "line"], "padding-top:14px;border-top:1px solid;")}>`
    + `<span ${look([color], "display:inline-block;width:8px;height:8px;border-radius:8px;margin-right:6px;")}></span>${lo(label)}`
    + `<div style="font-size:17px;font-weight:700;margin:2px 0;">${formatEur(amount)}</div>${lo(change(amount, before), 12.5)}</td>`;
  sections.push(card(
    lo(balance < 0 ? t.missing : t.left, 14)
    + `<div style="margin:2px 0 8px;white-space:nowrap;"><span ${look([balance < 0 ? "over" : "hi"], "font-size:42px;line-height:1.15;font-weight:800;letter-spacing:-1.2px;")}>${whole}</span><span ${look(["lo"], "font-size:22px;font-weight:700;")}>,${cents}</span></div>`
    + rateLine + chart
    + table(`<tr>${figure("in", t.income, now.income, prev?.income ?? 0)}${figure("out", t.expense, now.expense, prev?.expense ?? 0)}</tr>`, "margin-top:16px;"),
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

  const button = d.appUrl
    ? `<a href="${escapeHtml(d.appUrl)}" ${look(["fill", "onfill"], "display:block;border-radius:99px;text-align:center;font-size:15px;font-weight:600;padding:15px;margin:16px 0 18px;text-decoration:none;")}>${t.open}</a>`
    : "";
  const settings = d.settingsUrl
    ? `<a href="${escapeHtml(d.settingsUrl)}" ${look(["lo"], "text-decoration:underline;")}>${t.footerLink}</a>`
    : t.footerLink;

  return `<!DOCTYPE html><html lang="${resolveEmailLang(d.language)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><style>:root{color-scheme:light dark}@media (prefers-color-scheme:dark){${DARK_CSS}}</style></head>
<body ${look(["bg"], "margin:0;padding:0;")}>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" ${look(["bg"])}><tr><td align="center" style="padding:22px 14px 26px;">
<div ${look(["hi"], "max-width:560px;margin:0 auto;text-align:left;font-family:Roboto,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;line-height:1.35;")}>
${table(`<tr><td width="50">${LOGO}</td><td ${look(["hi"], "font-size:20px;font-weight:700;")}>${t.months[d.month - 1]} ${d.year}<br>${lo(d.family ? t.summaryFamily : t.summary)}</td></tr>`, "margin:0 0 16px;")}
${sections.join("\n")}
${button}
<div ${look(["lo"], "text-align:center;font-size:12.5px;")}>${t.footerBeforeLink}${settings}${t.footerAfterLink}</div>
</div></td></tr></table>
</body></html>`;
}
