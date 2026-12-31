// Look shared by the summary e-mails: the app's colours, cards and rows as the
// inline-styled tables mail clients understand.
import { escapeHtml } from "./monthlySummary";
import { resolveEmailLang, type MonthlyEmailText } from "./monthlyEmailText";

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
  overbar: { css: "background", light: "#B91C1C", dark: "#FF8F86" },
  hi: { css: "color", light: "#1C1915", dark: "#F4F4F6" },
  lo: { css: "color", light: "#5F5749", dark: "#A4A4B0" },
  onfill: { css: "color", light: "#FBF7EE", dark: "#131316" },
  good: { css: "color", light: "#0A6348", dark: "#7FE0B8" },
  over: { css: "color", light: "#B91C1C", dark: "#FF8F86" },
  line: { css: "border-color", light: "#E6DECD", dark: "#2A2A31" },
} as const;
export type Color = keyof typeof COLORS;

const DARK_CSS = Object.entries(COLORS).map(([k, c]) => `.f-${k}{${c.css}:${c.dark}!important}`).join("");

// class + style attributes with the given colours
export function look(colors: Color[], css = ""): string {
  const inline = colors.map((k) => `${COLORS[k].css}:${COLORS[k].light};`).join("");
  return `class="${colors.map((k) => `f-${k}`).join(" ")}" style="${css}${inline}"`;
}

export const table = (rows: string, css = "") =>
  `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;${css}">${rows}</table>`;
export const card = (content: string) =>
  `<div ${look(["card"], "border-radius:22px;padding:20px;margin-bottom:12px;")}>${content}</div>`;
export const lo = (s: string, size = 13) => `<span ${look(["lo"], `font-size:${size}px;font-weight:400;`)}>${s}</span>`;
export const pill = (s: string, bg: Color, fg: Color) =>
  `<span ${look([bg, fg], "display:inline-block;font-size:12.5px;font-weight:600;border-radius:99px;padding:4px 10px;white-space:nowrap;")}>${s}</span>`;
export const heading = (s: string, right = "") =>
  table(`<tr><td ${look(["hi"], "font-size:16px;font-weight:700;")}>${s}</td><td align="right" ${look(["hi"], "font-size:16px;font-weight:700;white-space:nowrap;")}>${right}</td></tr>`, "margin-bottom:10px;");
export const pair = (left: string, right: string, css: string, colors: Color[] = ["hi"]) =>
  `<tr><td ${look(colors, `${css}font-size:15px;`)}>${left}</td><td align="right" ${look(colors, `${css}font-size:15px;font-weight:600;white-space:nowrap;padding-left:10px;`)}>${right}</td></tr>`;
// Rows with a hairline between them
export const list = (rows: [string, string][], css = "") =>
  table(rows.map(([l, r], i) => pair(l, r, `padding:9px 0;${i ? "border-top:1px solid;" : ""}`, i ? ["hi", "line"] : ["hi"])).join(""), css);
export const progress = (pct: number, color: Color) => {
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

// "1 234" + ",56 €": the figure an e-mail opens with
export function bigAmount(amount: number, color: Color): string {
  const [whole, cents] = formatEur(amount).split(",");
  return `<div style="margin:2px 0 8px;white-space:nowrap;"><span ${look([color], "font-size:42px;line-height:1.15;font-weight:800;letter-spacing:-1.2px;")}>${whole}</span><span ${look(["lo"], "font-size:22px;font-weight:700;")}>,${cents}</span></div>`;
}

// "o 46,20 € viac": an amount against the one of the month before
export function changeText(t: MonthlyEmailText, amount: number, before: number, inPrev: string): string {
  const diff = Math.round((amount - before) * 100) / 100;
  if (diff === 0) return t.same(inPrev);
  if (before === 0) return t.nothing(inPrev);
  return diff > 0 ? t.more(formatEur(diff)) : t.less(formatEur(-diff));
}

// Income and expenses side by side, each with a note below
export function figures(t: MonthlyEmailText, income: { amount: number; note: string }, expense: { amount: number; note: string }): string {
  const figure = (color: Color, label: string, f: { amount: number; note: string }) =>
    `<td width="50%" valign="top" ${look(["hi", "line"], "padding-top:14px;border-top:1px solid;")}>`
    + `<span ${look([color], "display:inline-block;width:8px;height:8px;border-radius:8px;margin-right:6px;")}></span>${lo(label)}`
    + `<div style="font-size:17px;font-weight:700;margin:2px 0;">${formatEur(f.amount)}</div>${lo(f.note, 12.5)}</td>`;
  return table(`<tr>${figure("in", t.income, income)}${figure("out", t.expense, expense)}</tr>`, "margin-top:16px;");
}

export interface EmailLinks {
  // Targets of the "open" button and of the footer link; left out when absent.
  appUrl?: string;
  settingsUrl?: string;
}

// The whole document: header, the given cards, the "open" button and the footer
export function emailPage(d: EmailLinks & {
  language?: string | null;
  t: MonthlyEmailText;
  title: string;
  subtitle: string;
  sections: string[];
  footer: { before: string; after: string };
}): string {
  const button = d.appUrl
    ? `<a href="${escapeHtml(d.appUrl)}" ${look(["fill", "onfill"], "display:block;border-radius:99px;text-align:center;font-size:15px;font-weight:600;padding:15px;margin:16px 0 18px;text-decoration:none;")}>${d.t.open}</a>`
    : "";
  const settings = d.settingsUrl
    ? `<a href="${escapeHtml(d.settingsUrl)}" ${look(["lo"], "text-decoration:underline;")}>${d.t.footerLink}</a>`
    : d.t.footerLink;

  return `<!DOCTYPE html><html lang="${resolveEmailLang(d.language)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><style>:root{color-scheme:light dark}@media (prefers-color-scheme:dark){${DARK_CSS}}</style></head>
<body ${look(["bg"], "margin:0;padding:0;")}>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" ${look(["bg"])}><tr><td align="center" style="padding:22px 14px 26px;">
<div ${look(["hi"], "max-width:560px;margin:0 auto;text-align:left;font-family:Roboto,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;line-height:1.35;")}>
${table(`<tr><td width="50">${LOGO}</td><td ${look(["hi"], "font-size:20px;font-weight:700;")}>${d.title}<br>${lo(d.subtitle)}</td></tr>`, "margin:0 0 16px;")}
${d.sections.join("\n")}
${button}
<div ${look(["lo"], "text-align:center;font-size:12.5px;")}>${d.footer.before}${settings}${d.footer.after}</div>
</div></td></tr></table>
</body></html>`;
}
