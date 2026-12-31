// Texts of the mid-month summary e-mail (15th of the month) in the five app
// languages. Language is users.language; unknown or missing falls back to Slovak.
// Everything the two e-mails have in common comes from the monthly one.
import { few, fewPl, monthlyEmailText, resolveEmailLang, type EmailLang } from "./monthlyEmailText";

export interface MidMonthEmailText {
  title: string;
  summary: string;
  /** Month names as they follow a day ("15. januára"). */
  monthsOfDay: readonly string[];
  range: (month: string, year: number) => string;
  comparedWith: (month: string) => string;
  left: string;
  missing: string;
  toPay: string;
  toCome: string;
  leftAfter: string;
  missingAfter: string;
  limits: string;
  exceeded: (n: number) => string;
  remaining: (amount: string) => string;
  footerBeforeLink: string;
  footerAfterLink: string;
}

const TEXTS: Record<EmailLang, MidMonthEmailText> = {
  sk: {
    title: "Finvu — Súhrn v polovici mesiaca",
    summary: "Polovica mesiaca",
    monthsOfDay: ["januára", "februára", "marca", "apríla", "mája", "júna", "júla", "augusta", "septembra", "októbra", "novembra", "decembra"],
    range: (m, y) => `1. – 15. ${m} ${y}`,
    comparedWith: (m) => `Porovnané s 1. – 15. ${m}`,
    left: "Zatiaľ zostalo",
    missing: "Zatiaľ chýba",
    toPay: "Do konca mesiaca zaplatíš",
    toCome: "Ešte príde",
    leftAfter: "Potom zostane",
    missingAfter: "Potom bude chýbať",
    limits: "Limity",
    exceeded: (n) => few(n, "1 prekročený", `${n} prekročené`, `${n} prekročených`),
    remaining: (x) => `zostáva ${x}`,
    footerBeforeLink: "Súhrn vypneš v ",
    footerAfterLink: ".",
  },
  cs: {
    title: "Finvu — Souhrn v polovině měsíce",
    summary: "Polovina měsíce",
    monthsOfDay: ["ledna", "února", "března", "dubna", "května", "června", "července", "srpna", "září", "října", "listopadu", "prosince"],
    range: (m, y) => `1. – 15. ${m} ${y}`,
    comparedWith: (m) => `Porovnáno s 1. – 15. ${m}`,
    left: "Zatím zbylo",
    missing: "Zatím chybí",
    toPay: "Do konce měsíce zaplatíš",
    toCome: "Ještě přijde",
    leftAfter: "Potom zbude",
    missingAfter: "Potom bude chybět",
    limits: "Limity",
    exceeded: (n) => few(n, "1 překročený", `${n} překročené`, `${n} překročených`),
    remaining: (x) => `zbývá ${x}`,
    footerBeforeLink: "Souhrn vypneš v ",
    footerAfterLink: ".",
  },
  pl: {
    title: "Finvu — Podsumowanie w połowie miesiąca",
    summary: "Połowa miesiąca",
    monthsOfDay: ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"],
    range: (m, y) => `1–15 ${m} ${y}`,
    comparedWith: (m) => `W porównaniu z 1–15 ${m}`,
    left: "Na razie zostało",
    missing: "Na razie brakuje",
    toPay: "Do końca miesiąca zapłacisz",
    toCome: "Jeszcze wpłynie",
    leftAfter: "Potem zostanie",
    missingAfter: "Potem zabraknie",
    limits: "Limity",
    exceeded: (n) => fewPl(n, "1 przekroczony", `${n} przekroczone`, `${n} przekroczonych`),
    remaining: (x) => `zostało ${x}`,
    footerBeforeLink: "Podsumowanie wyłączysz w ",
    footerAfterLink: ".",
  },
  hu: {
    title: "Finvu — Hónap közepi összefoglaló",
    summary: "A hónap közepe",
    monthsOfDay: ["január", "február", "március", "április", "május", "június", "július", "augusztus", "szeptember", "október", "november", "december"],
    range: (m, y) => `${y}. ${m} 1–15.`,
    comparedWith: (m) => `Összevetve: ${m} 1–15.`,
    left: "Eddig maradt",
    missing: "Eddig hiányzik",
    toPay: "A hónap végéig fizetendő",
    toCome: "Még érkezik",
    leftAfter: "Utána marad",
    missingAfter: "Utána hiányozni fog",
    limits: "Limitek",
    exceeded: (n) => `${n} túllépve`,
    remaining: (x) => `maradt ${x}`,
    footerBeforeLink: "Az összefoglalót a ",
    footerAfterLink: " kapcsolhatod ki.",
  },
  en: {
    title: "Finvu — Mid-month summary",
    summary: "Mid-month",
    monthsOfDay: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
    range: (m, y) => `1–15 ${m} ${y}`,
    comparedWith: (m) => `Compared with 1–15 ${m}`,
    left: "Left so far",
    missing: "Short so far",
    toPay: "Still to pay this month",
    toCome: "Still to come in",
    leftAfter: "Left after that",
    missingAfter: "Short after that",
    limits: "Limits",
    exceeded: (n) => `${n} exceeded`,
    remaining: (x) => `${x} left`,
    footerBeforeLink: "Turn off this summary in ",
    footerAfterLink: ".",
  },
};

// Texts, title and subject for one user, in their language.
export function midMonthLabels(language: string | null | undefined, month: number, year: number) {
  const t = TEXTS[resolveEmailLang(language)];
  const label = t.range(t.monthsOfDay[month - 1], year);
  return { t, shared: monthlyEmailText(language), label, subject: `${t.title} (${label})` };
}
