// Texts of the monthly summary e-mail in the five app languages. The language is
// users.language; anything unknown or missing falls back to Slovak (the column default).
export type EmailLang = "sk" | "cs" | "pl" | "hu" | "en";

export interface MonthlyEmailText {
  subject: (monthLabel: string) => string;
  months: readonly string[];
  monthsShort: readonly string[];
  /** "in January", as the language says it. */
  inMonth: readonly string[];
  income: string;
  expense: string;
  noDescription: string;
  paused: string;
  footerLink: string;
  summary: string;
  summaryFamily: string;
  left: string;
  missing: string;
  ofIncome: (pct: string) => string;
  noIncome: string;
  same: (inMonth: string) => string;
  nothing: (inMonth: string) => string;
  more: (amount: string) => string;
  less: (amount: string) => string;
  overLimit: string;
  categories: (n: number) => string;
  ofLimit: (spent: string, limit: string) => string;
  topCategories: string;
  uncategorized: string;
  otherCategories: (n: number) => string;
  largest: string;
  byMember: string;
  upcoming: (inMonth: string, family: boolean) => string;
  day: (day: number, month: number) => string;
  payment: string;
  otherPayments: (n: number) => string;
  goals: string;
  ofTarget: (saved: string, target: string) => string;
  open: string;
  footerBeforeLink: string;
  footerAfterLink: string;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
// Plural forms: 1 / 2–4 / the rest. Polish also uses the middle form for 22–24, 32–34…
export const few = (n: number, one: string, some: string, many: string) => (n === 1 ? one : n >= 2 && n <= 4 ? some : many);
export const fewPl = (n: number, one: string, some: string, many: string) =>
  n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? some : many;

const sk: MonthlyEmailText = {
  subject: (m) => `Finvu — Mesačný súhrn (${m})`,
  months: ["Január", "Február", "Marec", "Apríl", "Máj", "Jún", "Júl", "August", "September", "Október", "November", "December"],
  monthsShort: ["Jan", "Feb", "Mar", "Apr", "Máj", "Jún", "Júl", "Aug", "Sep", "Okt", "Nov", "Dec"],
  inMonth: ["v januári", "vo februári", "v marci", "v apríli", "v máji", "v júni", "v júli", "v auguste", "v septembri", "v októbri", "v novembri", "v decembri"],
  income: "Príjmy",
  expense: "Výdavky",
  noDescription: "Bez popisu",
  paused: "(pozastavený)",
  footerLink: "Nastaveniach",
  summary: "Mesačný súhrn",
  summaryFamily: "Súhrn rodiny",
  left: "Tento mesiac zostalo",
  missing: "Tento mesiac chýbalo",
  ofIncome: (p) => `${p} príjmov`,
  noIncome: "Tento mesiac bez príjmov",
  same: (inMonth) => `ako ${inMonth}`,
  nothing: (inMonth) => `${inMonth} nič`,
  more: (x) => `o ${x} viac`,
  less: (x) => `o ${x} menej`,
  overLimit: "Nad limitom",
  categories: (n) => `${n} ${few(n, "kategória", "kategórie", "kategórií")}`,
  ofLimit: (spent, limit) => `${spent} z limitu ${limit}`,
  topCategories: "Kam išli peniaze",
  uncategorized: "Bez kategórie",
  otherCategories: (n) => few(n, "1 ďalšia kategória", `${n} ďalšie kategórie`, `Ostatných ${n} kategórií`),
  largest: "Najväčšia platba",
  byMember: "Kto koľko",
  upcoming: (inMonth, family) => `${cap(inMonth)} ${family ? "zaplatíte" : "zaplatíš"}`,
  day: (d, m) => `${d}.\u00a0${m}.`,
  payment: "Platba",
  otherPayments: (n) => few(n, "1 ďalšia platba", `${n} ďalšie platby`, `Ďalších ${n} platieb`),
  goals: "Sporenie",
  ofTarget: (a, b) => `${a} z ${b}`,
  open: "Otvoriť Finvu",
  footerBeforeLink: "Súhrn vypneš alebo zmeníš v ",
  footerAfterLink: ".",
};

const cs: MonthlyEmailText = {
  subject: (m) => `Finvu — Měsíční souhrn (${m})`,
  months: ["Leden", "Únor", "Březen", "Duben", "Květen", "Červen", "Červenec", "Srpen", "Září", "Říjen", "Listopad", "Prosinec"],
  monthsShort: ["Led", "Úno", "Bře", "Dub", "Kvě", "Čvn", "Čvc", "Srp", "Zář", "Říj", "Lis", "Pro"],
  inMonth: ["v lednu", "v únoru", "v březnu", "v dubnu", "v květnu", "v červnu", "v červenci", "v srpnu", "v září", "v říjnu", "v listopadu", "v prosinci"],
  income: "Příjmy",
  expense: "Výdaje",
  noDescription: "Bez popisu",
  paused: "(pozastaveno)",
  footerLink: "Nastavení",
  summary: "Měsíční souhrn",
  summaryFamily: "Souhrn rodiny",
  left: "Tento měsíc zbylo",
  missing: "Tento měsíc chybělo",
  ofIncome: (p) => `${p} příjmů`,
  noIncome: "Tento měsíc bez příjmů",
  same: (inMonth) => `jako ${inMonth}`,
  nothing: (inMonth) => `${inMonth} nic`,
  more: (x) => `o ${x} víc`,
  less: (x) => `o ${x} méně`,
  overLimit: "Nad limitem",
  categories: (n) => `${n} ${few(n, "kategorie", "kategorie", "kategorií")}`,
  ofLimit: (spent, limit) => `${spent} z limitu ${limit}`,
  topCategories: "Kam šly peníze",
  uncategorized: "Bez kategorie",
  otherCategories: (n) => few(n, "1 další kategorie", `${n} další kategorie`, `Ostatních ${n} kategorií`),
  largest: "Největší platba",
  byMember: "Kdo kolik",
  upcoming: (inMonth, family) => `${cap(inMonth)} ${family ? "zaplatíte" : "zaplatíš"}`,
  day: (d, m) => `${d}.\u00a0${m}.`,
  payment: "Platba",
  otherPayments: (n) => few(n, "1 další platba", `${n} další platby`, `Dalších ${n} plateb`),
  goals: "Spoření",
  ofTarget: (a, b) => `${a} z ${b}`,
  open: "Otevřít Finvu",
  footerBeforeLink: "Souhrn vypneš nebo změníš v ",
  footerAfterLink: ".",
};

const pl: MonthlyEmailText = {
  subject: (m) => `Finvu — Podsumowanie miesiąca (${m})`,
  months: ["Styczeń", "Luty", "Marzec", "Kwiecień", "Maj", "Czerwiec", "Lipiec", "Sierpień", "Wrzesień", "Październik", "Listopad", "Grudzień"],
  monthsShort: ["Sty", "Lut", "Mar", "Kwi", "Maj", "Cze", "Lip", "Sie", "Wrz", "Paź", "Lis", "Gru"],
  inMonth: ["w styczniu", "w lutym", "w marcu", "w kwietniu", "w maju", "w czerwcu", "w lipcu", "w sierpniu", "we wrześniu", "w październiku", "w listopadzie", "w grudniu"],
  income: "Przychody",
  expense: "Wydatki",
  noDescription: "Bez opisu",
  paused: "(wstrzymany)",
  footerLink: "Ustawieniach",
  summary: "Podsumowanie miesiąca",
  summaryFamily: "Podsumowanie rodziny",
  left: "W tym miesiącu zostało",
  missing: "W tym miesiącu zabrakło",
  ofIncome: (p) => `${p} przychodów`,
  noIncome: "Ten miesiąc bez przychodów",
  same: (inMonth) => `jak ${inMonth}`,
  nothing: (inMonth) => `${inMonth} nic`,
  more: (x) => `o ${x} więcej`,
  less: (x) => `o ${x} mniej`,
  overLimit: "Ponad limit",
  categories: (n) => `${n} ${fewPl(n, "kategoria", "kategorie", "kategorii")}`,
  ofLimit: (spent, limit) => `${spent} z limitu ${limit}`,
  topCategories: "Na co poszły pieniądze",
  uncategorized: "Bez kategorii",
  otherCategories: (n) => fewPl(n, "1 inna kategoria", `${n} inne kategorie`, `${n} innych kategorii`),
  largest: "Największa płatność",
  byMember: "Kto ile",
  upcoming: (inMonth, family) => `${cap(inMonth)} ${family ? "zapłacicie" : "zapłacisz"}`,
  day: (d, m) => `${d}.${String(m).padStart(2, "0")}`,
  payment: "Płatność",
  otherPayments: (n) => fewPl(n, "1 inna płatność", `${n} inne płatności`, `${n} innych płatności`),
  goals: "Oszczędzanie",
  ofTarget: (a, b) => `${a} z ${b}`,
  open: "Otwórz Finvu",
  footerBeforeLink: "Podsumowanie wyłączysz lub zmienisz w ",
  footerAfterLink: ".",
};

const hu: MonthlyEmailText = {
  subject: (m) => `Finvu — Havi összefoglaló (${m})`,
  months: ["Január", "Február", "Március", "Április", "Május", "Június", "Július", "Augusztus", "Szeptember", "Október", "November", "December"],
  monthsShort: ["Jan", "Feb", "Már", "Ápr", "Máj", "Jún", "Júl", "Aug", "Sze", "Okt", "Nov", "Dec"],
  inMonth: ["januárban", "februárban", "márciusban", "áprilisban", "májusban", "júniusban", "júliusban", "augusztusban", "szeptemberben", "októberben", "novemberben", "decemberben"],
  income: "Bevételek",
  expense: "Kiadások",
  noDescription: "Leírás nélkül",
  paused: "(szüneteltetve)",
  footerLink: "Beállításokban",
  summary: "Havi összefoglaló",
  summaryFamily: "Családi összefoglaló",
  left: "Ebben a hónapban maradt",
  missing: "Ebben a hónapban hiányzott",
  ofIncome: (p) => `a bevétel ${p}-a`,
  noIncome: "Ebben a hónapban nem volt bevétel",
  same: (inMonth) => `mint ${inMonth}`,
  nothing: (inMonth) => `${inMonth} semmi`,
  more: (x) => `${x}-val több`,
  less: (x) => `${x}-val kevesebb`,
  overLimit: "Limit felett",
  categories: (n) => `${n} kategória`,
  ofLimit: (spent, limit) => `${spent}, limit: ${limit}`,
  topCategories: "Mire ment el a pénz",
  uncategorized: "Kategória nélkül",
  otherCategories: (n) => `Még ${n} kategória`,
  largest: "Legnagyobb fizetés",
  byMember: "Ki mennyit",
  upcoming: (inMonth) => `${cap(inMonth)} fizetendő`,
  day: (d, m) => `${m}.\u00a0${d}.`,
  payment: "Fizetés",
  otherPayments: (n) => `Még ${n} fizetés`,
  goals: "Megtakarítás",
  ofTarget: (a, b) => `${a} / ${b}`,
  open: "Finvu megnyitása",
  footerBeforeLink: "Az összefoglalót a ",
  footerAfterLink: " kapcsolhatod ki vagy módosíthatod.",
};

const en: MonthlyEmailText = {
  subject: (m) => `Finvu — Monthly summary (${m})`,
  months: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  monthsShort: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  inMonth: ["in January", "in February", "in March", "in April", "in May", "in June", "in July", "in August", "in September", "in October", "in November", "in December"],
  income: "Income",
  expense: "Expenses",
  noDescription: "No description",
  paused: "(paused)",
  footerLink: "Settings",
  summary: "Monthly summary",
  summaryFamily: "Family summary",
  left: "Left this month",
  missing: "Short this month",
  ofIncome: (p) => `${p} of income`,
  noIncome: "No income this month",
  same: (inMonth) => `same as ${inMonth}`,
  nothing: (inMonth) => `nothing ${inMonth}`,
  more: (x) => `${x} more`,
  less: (x) => `${x} less`,
  overLimit: "Over budget",
  categories: (n) => `${n} ${n === 1 ? "category" : "categories"}`,
  ofLimit: (spent, limit) => `${spent} of the ${limit} limit`,
  topCategories: "Where the money went",
  uncategorized: "No category",
  otherCategories: (n) => `${n} other ${n === 1 ? "category" : "categories"}`,
  largest: "Largest payment",
  byMember: "By person",
  upcoming: (inMonth) => `Due ${inMonth}`,
  day: (d, m) => `${d}\u00a0${en.monthsShort[m - 1]}`,
  payment: "Payment",
  otherPayments: (n) => `${n} other ${n === 1 ? "payment" : "payments"}`,
  goals: "Savings",
  ofTarget: (a, b) => `${a} of ${b}`,
  open: "Open Finvu",
  footerBeforeLink: "Turn off or change this summary in ",
  footerAfterLink: ".",
};

const TEXTS: Record<EmailLang, MonthlyEmailText> = { sk, cs, pl, hu, en };

export function resolveEmailLang(language: string | null | undefined): EmailLang {
  return language && Object.prototype.hasOwnProperty.call(TEXTS, language) ? (language as EmailLang) : "sk";
}

export function monthlyEmailText(language: string | null | undefined): MonthlyEmailText {
  return TEXTS[resolveEmailLang(language)];
}
