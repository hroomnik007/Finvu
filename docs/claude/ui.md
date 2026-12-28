# Finvu — layout, UI pravidlá a štýlovanie

Detail k `finance-tracker/CLAUDE.md`. Čítaj pri zmene UI alebo vzhľadu.

## Štýlovanie (detail)
- **Štýlovanie (ako to v appke naozaj funguje)**: dominuje inline `style={{…}}` s CSS premennými (v `src/` je ~2000 `style={` v 69 súboroch; Tailwind triedy sú vzácne, väčšinou len layout utility ako `flex`, `grid`, `hidden lg:flex`). Globálne štýly sú v `src/index.css` (Tailwind import, `--aurora-*` tokeny pre dark aj light, ~110 pomenovaných tried, napr. `.dense-card`, `.btn-primary`, `.input`)
  - **Farby, pozadia, okraje a tiene vždy cez tokeny** (`var(--aurora-glass)`, `--aurora-gline`, `--aurora-hi/lo/faint`, `--aurora-hover`, `--aurora-card-shadow`, akcenty `--aurora-violet/emerald/rose/amber/cyan`) — nikdy hardcoded hex/rgba, inak sa rozbije light mode
  - **Menej rámikov (V2, 2026-12-09, inšpirácia Revolut)**: karty (`GlassCard`, `.dense-card`, `HeroCard`) sú plocha bez obrysu (`1px solid transparent`, veľkosť sa nemení). Prvok so sklenenou výplňou v inej ploche nemá obrys. V hero sú čísla len popis + hodnota (`.hero-card` v `index.css` ruší výplň a rám sklenených dlaždíc). Deliace čiary medzi riadkami (`borderTop` s `--aurora-gline`) ostávajú. Obrys len pri výbere, zaostrení alebo stave (nad limitom). Filtračné čipy cez `chipColors()` (`utils/chip.ts`): aktívny `--aurora-hi` s textom `--aurora-bg`, neaktívny len výplň
  - **Okná a vysúvacie panely (M1, 2026-12-09)**: v tmavej téme tmavomodré `--aurora-panel` #0B1828; staré `--bg`/`--bg2`/`--bg3`/`--bg4` tiež v modrej (boli fialovo-čierne). BottomSheet má obrys `--aurora-gline`, žiadnu fialovú žiaru
  - **Najprv použi zdieľaný komponent**: `GlassCard` (sklenená karta), `HeroCard`, `CategoryDonutCard`, `DenseList` (`.dense-card`), `BottomSheet`/`CompactModal`, `ConfirmDialog`. Nový vzhľad karty nepíš odznova, rozšír tieto
  - **Pomenovaná trieda v `index.css`** patrí tam, kde inline štýl nevie: `:hover`/`@media (hover: hover)`, media queries (`.dt-only`, `.mb-only`), pseudo-elementy, animácie, štýly opakované v mnohých súboroch
  - **Inline štýl** je v poriadku pre hodnoty závislé od props/stavu/dát (farba kategórie, šírka progress baru, `transform`), pre jednorazové rozmery a pre `style` override na zdieľanom komponente (`<GlassCard style={{ padding: 20 }}>`)
  - **Tailwind utility triedy** na jednoduchý layout a responzivitu (`flex`, `grid`, `gap-*`, `hidden lg:flex`); nemiešať Tailwind a inline štýl pre tú istú vlastnosť

## Layout & UI pravidlá

### Grid a šírky
- Kostra aplikácie (navigácia, `Topbar`, obsah stránky v `PullToRefresh`) je v `src/App.tsx`; presné štýly wrapperov pozri tam
- Šírku a centrovanie obsahu riadi `PullToRefresh` (`PAGE_MAX_WIDTH` = 1232): nastaví CSS premennú `--page-inset` na scroll kontajneri a stránky ju pridávajú do horizontálneho paddingu (`padding: 20px calc(20px + var(--page-inset, 0px))`), takže scrollbar ostáva na okraji obrazovky. Na page-level komponentoch (Dashboard, Income, …) sa nepoužíva `max-w-*`; k 2026-11-13 sa `max-w-*` v `src/` vyskytuje len v `ConfirmDialog` (dialóg, nie stránka). Sidebar a Topbar zostávajú na celú šírku
- **Hero karty (H1 A, 2026-12-09)**: na desktope sú čísla v jednom riadku vpravo od veľkej sumy, lišta pod celým riadkom. Kategórie a Sporenie cez `.hero-split` > suma + `.hero-stats`; ostatné cez `HeroLedger` (nižšie)
- **Hero ako na mobile aj na desktope (2026-12-10, majiteľ)**: Prehľad / Príjmy / Variabilné / Fixné / Domácnosť majú jediný `HeroLedger` pre všetky šírky (staré desktopové bloky odstránené), všetky hero karty majú vzhľad z mobilu (odtieň v rohu, suma jednou farbou, čísla s deliacimi čiarami). Rozloženie podľa šírky karty (`@container` na `.hero-ledger-box`, od 680 px): široká karta = čísla vpravo od sumy a vety, pás pod celým riadkom; úzka (mobil, úzky desktop) = pás a čísla pod sumou
- **Hero karty na mobile (HM, 2026-12-09)**: namiesto škvŕn jeden odtieň farby modulu v rohu (`--hero-tint`, prop `tint`), suma jednou farbou (centy menšie), Prehľad / Príjmy / Fixné / Domácnosť majú `HeroLedger`: veta pod sumou, pás o mesiaci a riadok čísel ako na výpise (bodky = časti pásu). Kategórie a Sporenie majú len vzhľad riadku čísel cez CSS. **Variabilné (VH V1, 2026-12-10)**: do troch kategórií má každá svoje číslo; od štyroch dve najväčšie a tretie „Ďalších N“ so súčtom, ostatné sú v páse šedé dieliky (ľubovoľný počet sa zmestí). Ťuknutie na kategóriu ju vyberie; s vybraným čipom hero ukáže „X % z variabilných výdavkov“ a Transakcie / Denne / Najväčšia
- Dashboard má na desktope (lg+) dva stĺpce (hlavný obsah vľavo, kontextový panel vpravo), na mobile jeden stĺpec; presné rozmery pozri `src/pages/Dashboard.tsx`

### Sidebar
- Komponent `src/components/AppNav.tsx`; má rozbalený a zbalený stav, šírky idú cez CSS premenné `--sidebar-w` a `--sidebar-collapsed-w`. Tlačidlo zbaliť/rozbaliť je okrúhly 24 px gombík v strede pravej hrany panela (`.nav-edge`, vždy viditeľný; N1 2026-12-09 na želanie majiteľa, ako pred redizajnom). Je mimo `<aside>` v obale `.nav-shell`, lebo `overflow: hidden` panela ho kedysi orezal napoly. Nie pri logu, nie riadok dole, nie v hornej lište, nie vysúvanie po podržaní myši (všetko zamietnuté)

### Veľkosť písma
- Najmenej **13 px** (B7, 2026-12-22). Výnimky: popisky spodnej lišty, tabuľka v Ročnom na mobile, slogan pod logom a prepínač Mesačne / Ročne vo Fixných (12 px), iniciály v malých avataroch

### Farby a pozadie
- **Pozadie (BG B2, 2026-12-10)**: `--aurora-bg-image` = jemné zrno (SVG `feTurbulence`, dlaždica 160 px, zahladí schodíky prechodu na OLED) + svetlo zhora v strede + zvislý prechod (tmavá: #071F3B → #00070F, svetlá: #EEF5FD → #D3E4F5). Statické, žiadny pohyb
- Pozadie stránky a farby všeobecne: tokeny `--aurora-bg` / `--aurora-bg-image` a ostatné `--aurora-*` z `src/index.css` (dark aj light), nie hardcoded hex

### Dashboard — sekcie
Pevné detaily jednotlivých sekcií sa tu nevedú (zastarávali) — zdroj pravdy je `src/pages/Dashboard.tsx`. Stručne: hero karta (`HeroCard`; tretie číslo je „Zmena v decembri“ = príjmy − výdavky mesiaca, D2 2026-12-09; posledný riadok odhadu sa volá „Koniec decembra (odhad)“, tvary mesiacov `t.dashboard.monthsIn` / `monthsLower`), karta denného rozpočtu, heatmapa výdavkov (`ExpenseHeatmap`) a donut graf (`CategoryDonutCard`: **každá kategória má vlastný dielik aj riadok, žiadne „Ďalšie“**, majiteľ 2026-12-22; podobné farby rozlíši `utils/distinctColors.ts`), rozpočet na desktope pod heatmapou a grafom na celú šírku ľavého stĺpca (`BudgetAttentionCard wide`: karty kategórií nad limitom a tesne pod ním, pod nimi „V limite“ v dvoch stĺpcoch; stav je v eurách „75 € nad limitom“ / „ostáva 100 €“; v rodinnom pohľade „len ty“ / „rodina“ podľa toho, čí limit to je), pravý panel (karty bez spoločného rámu, 320 px): nadchádzajúce platby → odhad konca mesiaca (`ForecastCard`: riadky výpočtu príjmy − fixné = ostáva na bežné míňanie − variabilné doteraz − variabilné do konca odhadom → výsledok, + zostatok účtu na konci) → sporenie ak `savings_enabled`. Mobil (audit 2026-12-28) je krátky, podrobnosti sa rozbaľujú na mieste: hero → odhad (`ForecastCard compact`: jedno číslo, výpočet pod „Ako to vychádza“) → 3 platby → rozpočet (len čo treba riešiť, zvyšok pod „V limite“) → `CategorySummaryCard` (pruh a 3 najväčšie, „Všetky kategórie“ otvorí celý graf) → sporenie po riadkoch → zbalené výdavky po dňoch. Farba „o X dní“ jedným pravidlom `utils/countdown.ts` (červená po termíne a dnes, oranžová zajtra, inak neutrálna). Mobil: jeden stĺpec; desktop (lg+): dva stĺpce.

### Responsive pravidlo
- Desktop (lg+): sidebar + 2-stĺpcový grid
- Mobile: bottom pill nav, vždy 4 záložky Prehľad · Výdavky · ＋ · Príjmy · Viac (`utils/bottomNav.ts`); Domácnosť, Hľadať, Sporenie, Ročný a Nastavenia sú vo „Viac“. Aktívna záložka bez boxu (fialová ikona + čiarka nad ňou), „+“ vystupuje z lišty (plávajúci FAB bol odstránený 2026-12), single column. Záložka „Výdavky“ ide rovno na variabilné výdavky; medzi Variabilné / Fixné / Kategórie sa prepína pásom `ExpenseTabs` nad stránkou (len mobil). „+“ na stránkach s vlastným formulárom (Príjmy, Variabilné, Fixné, Kategórie) otvorí ten formulár cez `requestPageAdd()` / `usePageAdd`, inde zdieľaný formulár v `GlobalFAB` s prepínačom typu. Toasty (`.toast-stack`) sú na mobile nad spodnou navigáciou

### Topbar
- Desktop: 2 sekcie — ľavá (greeting 22px bold + dátum) | pravá (toggle + monthNav + themeBtn + avatar)
- Mobile: Row1: logo | lupa (Hľadať, HL 2026-12-09) | notifikácie | avatar; Row2 (kde je mesiac alebo prepínač): vľavo „‹ December 2026 ▾ ›“ ako nadpis (ťuknutie otvorí mriežku mesiacov), vpravo Moje / Rodinné (len Prehľad, Ročný)
- Theme toggle: ☀️/🌙 button v Topbar (desktop aj mobile) — mení `data-theme` na `<html>` + localStorage

### Login/Register stránky
- Background: `var(--bg)` — NIE hardcoded `#0a0814` (kvôli light mode kompatibilite)
- Input polia: theme-aware — svetlé pozadie v light mode cez `inputStyle(focused, theme)` funkciu
- Theme toggle: `position: fixed, top: 16, right: 16` — dostupný pred prihlásením
- Language switcher (compact): `position: fixed, top: 16, left: 16` — vlajka + kód + chevron, dropdown `position: fixed`

### Zoznamy a formuláre transakcií
- Riadky Príjmov / Variabilných / Fixných na desktope: suma pri pravom okraji (`.row-end` > `.row-amount`), úprava a zmazanie ju pri hover nahradia (`index.css`, `@media (hover: hover)`); avatar člena je pred sumou. `DayHeader` má rovnaký bočný padding ako riadky
- Formulár výdavku aj príjmu: suma → názov (`NameField`, „Za čo?“ / „Názov“, celá šírka) → návrh kategórie → kategórie → dátum. Rýchly zápis (N5) bol 2026-12-09 odstránený
- Mobil Variabilné: čipy kategórií majú celý riadok, „Označiť“ je v hlavičke prvého dňa; dlhé podržanie riadku (`useLongPress`) spustí označovanie s tým riadkom
- Príjmy: karta „Rok“ bola odstránená (RK 2026-12-09, opakovala hero; súčet roka je tretie číslo v hero). Karta „Zdroje príjmov“ bola odstránená
- Hľadať (N6, 2026-12-10): rýchle filtre Tento mesiac / Minulý mesiac / Nad 100 € (nastavia dátum alebo minimum, druhé ťuknutie zruší), na mobile aj desktope; štítky len ak nejaké existujú. Posledné hľadania sa neukladajú (majiteľ nechce)
- Kategórie: súhrn navrchu počíta spoločné kategórie za celú rodinu (rovnako ako karty), vlastné len tebe

### Ročný prehľad
- Jedna karta „Rok 2026“ (R1, 2026-12-09): 4 čísla (Príjmy, Výdavky, Rozdiel, Úspora) a v decembri a januári pod čiarou zaujímavosti roka (`YearRecapTiles`, úspora sa neopakuje); vpravo hore rozsah mesiacov, ak nie je celý rok
- Graf: stĺpce mesiacov sú tlačidlá (R2), klik vyberie mesiac (ostatné stlmené, súhrn nad grafom, zvýraznený riadok tabuľky), druhý klik alebo Esc výber zruší. Mesiac aplikácie sa nemení. Na desktope stačí prejsť myšou (rovnaké zvýraznenie, po odchode zmizne), klik ho podrží

### Ročný prehľad — export
- „Exportovať ▾“ ponúka PDF report (A4: hlavička Rodina/meno · rok, 4 čísla, graf mesiacov, tabuľka mesiacov, kategórie s %) a CSV ako predtým. PDF robí `lib/annualPdf.ts` v prehliadači (jsPDF + Roboto načítané až pri exporte), rešpektuje Moje / Rodinné. Vložené písmo nemá znak „−“ (U+2212), v PDF sa píše „-“

### CsvImportModal
- Podporované banky: Revolut, Tatra banka, SLSP, mBank, 365.bank, Vlastný CSV
- 365.bank: semicolon delimiter, stĺpce `Dátum`/`Popis`/`Suma`/`Mena`/`Zostatok`
- Dostupný v: Príjmy, Variabilné výdavky, Fixné výdavky

### Kategórie
- Desktop header button: `Pridať kategóriu` (BEZ leading `+` — `Plus` ikona ho už zobrazuje)
- Celkové využitie rozpočtu: summary bar nad gridom — `totalSpent`/`totalLimit` zo všetkých kategórií s limitom
- `auto_limit` kategórie: budget limit sa auto-prepočíta keď sa zmení fixný výdavok s touto kategóriou

### Domácnosť
- Názov domácnosti sa zobrazuje s prefixom `"Rodina "` — napr. `"Rodina Bližňákovcov"`
- Hero: „Rodina X · Zmena v decembri“, čísla Príjmy / Výdavky / Členovia; riadok „Od začiatku sledovania“ odstránený (2026-12-09, bol to Celkový zostatok pod iným názvom)
- Default dashboard view: `family` keď `householdEnabled === true` a nie je uložená preferencia
- Spoločné kategórie: karty s rozdelením medzi členov (`SharedCategoriesCard`); zapnúť / zrušiť zdieľanie len po „Spravovať“, zrušenie sa potvrdzuje
- Aktivita: celý zvolený mesiac podľa dátumu platby (nie času zápisu), jeden stĺpec, ďalších 50 položiek sa načíta pri posune (`GET /api/households/:id/activity?limit&offset`, max 50); čas zápisu („pred 3 h“) len pri položkách zapísaných dnes. Čipy Všetci · člen filtrujú len zoznam, súčty nie. Desktop má vpravo lepkavú kartu mesiaca s výdavkami každého člena

### Uzávierka mesiaca
- `pages/MonthClose.tsx` + `hooks/useMonthClose.ts` (vlastné čísla): na desktope dva stĺpce (výsledok + nad limitom | bez kategórie + porovnanie s mesiacom predtým)
- Prehľad 1.–7. dňa: pás pod hero (`components/MonthCloseStrip.tsx`) „Uzavri november · +29,10 € · 1 kategória nad limitom“; otvorenie alebo ✕ ho skryje do ďalšieho mesiaca (`localStorage` `finvu_month_close_seen`)

## Known patterns & conventions
- **Zvolený mesiac platí len na stránke, kde bol vybraný** (`monthPick` v `App.tsx`): po prechode na inú stránku aj späť je vždy aktuálny mesiac (majiteľ 2026-12-09). Výnimka: Uzávierka → „Otvoriť mesiac“ otvorí uzavretý mesiac na Prehľade (`onMonthChange(m, y, 'dashboard')`)
- **Pozdrav na Prehľade**: ráno / popoludnie / večer; od 18:00 do rána „Dobrý večer“ („Dobrú noc“ je rozlúčka, kľúč `greetingNight` zrušený). Čiarka pred menom je správne (oslovenie)
- **Klávesové skratky** (zoznam aj v palete Ctrl K): ← zbalí a → rozbalí bočný panel (App.tsx), N nový výdavok, P nový príjem, / Hľadať (Topbar). Mimo textových polí a otvorených dialógov. Mesiac sa šípkami neprepína (majiteľ chce šípky na panel)
- **Okná (audit 2026-12-28)**: jeden základ pre všetky: `.dlg-overlay` > `.dlg` (index.css, na mobile panel zdola) + `DialogHeader` + `useModalA11y`. Formuláre `CompactModal`: posúva sa len telo, číselník a tlačidlo Uložiť ostávajú vždy viditeľné. Tlačidlo Späť v prehliadači a gesto späť zatvorí okno, nie stránku (`utils/modalHistory.ts`, zapína ho `useModalA11y`)
- **Import CSV vo formulári**: `CompactModal` `onImportCsv` pridá ikonu do hlavičky; v edit mode vždy `undefined`. Najprv zavrieť okno, CSV otvoriť po 150 ms
- **Výber kategórie** (`CategoryPicker`): v riadku je vždy celý počet kategórií (`utils/chipWidth.ts`), posúva sa po celých; „Všetky“ rozbalí mriežku
- **Import CSV button — desktop**: outlined style — `height: 40px`, `padding: 0 20px`, `borderRadius: 12px`, `border: 1.5px solid var(--violet)`, `background: transparent`, hover `rgba(124,58,237,0.08)`. Same height as primary Pridať button.
- **Import CSV button — mobile**: removed from header row entirely. Accessible via the add form's header icon when user taps the bottom-nav „+“.
- **Header row — mobile**: Income, VariableExpenses, FixedExpenses pages use `className="hidden lg:flex"` on the header row — completely hidden on mobile. The bottom-nav „+“ handles add, the form header handles Import CSV.
- **dashView default**: initializes from `localStorage || 'family'`. Force-reset to `'personal'` only fires after `!isLoading && user && !householdEnabled` — never before user data is loaded. Complementary effect sets `'family'` when household becomes enabled and no saved preference exists.
- **Pie chart interaction**: outer `pieChartCard` div has `onClick={() => { setClickedIndex(null); setLegendHoverIndex(null) }}`. Pie wrapper stops propagation. Three states: `activeIndex` (pie hover), `legendHoverIndex` (legend hover), `clickedIndex` (locked click). Effective display index = `clickedIndex ?? legendHoverIndex ?? activeIndex`. Legend items highlight on hover AND click. Segment expands for all three states via `activeShape={renderPieShape}`.
- **Settings useEffect**: NEVER call `html.setAttribute('data-theme', ...)` in Settings mount useEffect. Theme is managed by App.tsx IIFE on load and Topbar/Login `toggleTheme`. Settings only applies accent color and compact mode on mount.
- **Theme toggle buttons in Settings**: column layout (icon 18px above label 11px), `minWidth: 56px`, `padding: 8px 12px`, `borderRadius: 12px`, violet border+bg when active, `var(--bg3)` when inactive.
- **MutationObserver for theme reactivity**: ExpenseHeatmap, Settings theme state, and Topbar theme state all use `MutationObserver` on `document.documentElement` watching `data-theme` attribute to stay in sync when theme changes from another component.
- **Login/Register light mode**: background uses `var(--bg)` not hardcoded `#0a0814`. Input styles use theme-aware colors via `inputStyle(focused, theme)` function. Google button background/color also theme-aware.

## Modules
- **BottomSheet** (`components/BottomSheet.tsx`): props `open`, `onClose`, `title`, `children`; na mobile sa dá stiahnuť nadol, na desktope okno v strede

- Topbar má `NotificationCenter` ako self-contained komponent (vlastný state, vlastné API volania)
