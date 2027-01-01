# Finvu — layout, UI pravidlá a štýlovanie

Detail k `finance-tracker/CLAUDE.md`. Čítaj pri zmene UI alebo vzhľadu.

## Štýlovanie (detail)
- **Štýlovanie (ako to v appke naozaj funguje)**: dominuje inline `style={{…}}` s CSS premennými (v `src/` je ~2000 `style={` v 69 súboroch; Tailwind triedy sú vzácne, väčšinou len layout utility ako `flex`, `grid`, `hidden lg:flex`). Globálne štýly sú v `src/index.css` (Tailwind import, `--aurora-*` tokeny pre dark aj light, ~110 pomenovaných tried, napr. `.dense-card`, `.btn-primary`, `.input`)
  - **Farby, pozadia, okraje a tiene vždy cez tokeny** (`var(--aurora-glass)`, `--aurora-gline`, `--aurora-hi/lo/faint`, `--aurora-hover`, `--aurora-card-shadow`, akcenty `--aurora-violet/emerald/rose/amber/cyan`) — nikdy hardcoded hex/rgba, inak sa rozbije light mode
  - **Menej rámikov (V2, 2026-12-09, inšpirácia Revolut)**: karty (`GlassCard`, `.dense-card`, `HeroCard`) sú plocha bez obrysu (`1px solid transparent`, veľkosť sa nemení). Prvok so sklenenou výplňou v inej ploche nemá obrys. V hero sú čísla len popis + hodnota (`.hero-card` v `index.css` ruší výplň a rám sklenených dlaždíc). Deliace čiary medzi riadkami (`borderTop` s `--aurora-gline`) ostávajú. Obrys len pri výbere, zaostrení alebo stave (nad limitom). Filtračné čipy cez `chipColors()` (`utils/chip.ts`): aktívny `--aurora-hi` s textom `--aurora-bg`, neaktívny len výplň
  - **Nový vzhľad (NV, 2026-12-30, majiteľ)**: neutrálne plochy (svetlá: krémové pozadie #EFE8DA a karty #FBF7EE, čistá biela je pre majiteľa príliš silná, tmavá: skoro čierne pozadie a #17171B), aktívne prvky a hlavné tlačidlá sú čierne pilulky (v tmavej biele) cez `--aurora-fill` s textom `--aurora-on-fill`. Farba patrí dátam: `--aurora-in` príjmy, `--aurora-out` výdavky, `--aurora-save` sporenie, `--aurora-house` domácnosť. Žiadne gradienty na tlačidlách ani prepínačoch. Plochy: `--aurora-card` karta, `--aurora-soft` políčko v karte, `--aurora-track` podklad pásov. `--aurora-violet` je atrament témy (čierna / biela). Výber farby tlačidiel a pozadia v Nastaveniach majiteľ 2026-12-30 zrušil, uložené farby maže `forgetPickedColors()`
  - **Najprv použi zdieľaný komponent**: `GlassCard` (sklenená karta), `HeroCard`, `CategoryDonutCard`, `DenseList` (`.dense-card`), `BottomSheet`/`CompactModal`, `ConfirmDialog`. Nový vzhľad karty nepíš odznova, rozšír tieto
  - **Pomenovaná trieda v `index.css`** patrí tam, kde inline štýl nevie: `:hover`/`@media (hover: hover)`, media queries (`.dt-only`, `.mb-only`), pseudo-elementy, animácie, štýly opakované v mnohých súboroch
  - **Inline štýl** je v poriadku pre hodnoty závislé od props/stavu/dát (farba kategórie, šírka progress baru, `transform`), pre jednorazové rozmery a pre `style` override na zdieľanom komponente (`<GlassCard style={{ padding: 20 }}>`)
  - **Tailwind utility triedy** na jednoduchý layout a responzivitu (`flex`, `grid`, `gap-*`, `hidden lg:flex`); nemiešať Tailwind a inline štýl pre tú istú vlastnosť

## Layout & UI pravidlá

### Grid a šírky
- Kostra aplikácie (navigácia, `Topbar`, obsah stránky v `PullToRefresh`) je v `src/App.tsx`; presné štýly wrapperov pozri tam
- Šírku a centrovanie obsahu riadi `PullToRefresh` (`PAGE_MAX_WIDTH` = 1332, rovnaké ako `--page-max` hornej lišty): nastaví CSS premennú `--page-inset` na scroll kontajneri a stránky ju pridávajú do horizontálneho paddingu (`padding: 20px calc(20px + var(--page-inset, 0px))`), takže scrollbar ostáva na okraji obrazovky. Na page-level komponentoch (Dashboard, Income, …) sa nepoužíva `max-w-*`; k 2026-11-13 sa `max-w-*` v `src/` vyskytuje len v `ConfirmDialog` (dialóg, nie stránka). Topbar má rovnaké okraje ako stránka
- **Hero karty (H1 A, 2026-12-09)**: na desktope sú čísla v jednom riadku vpravo od veľkej sumy, lišta pod celým riadkom. Sporenie cez `.hero-split` > suma + `.hero-stats`; ostatné cez `HeroLedger` (nižšie)
- **Hero má plný odtieň farby stránky (NV, 2026-12-30, majiteľ)**: `HeroCard variant="income|expense|savings|household"` → `.hero-card.is-tinted`, aby sa nikdy neplietol s bielou kartou transakcie. Prehľad má `neutral`
- **Hero ako na mobile aj na desktope (2026-12-10, majiteľ)**: Príjmy / Variabilné / Fixné / Domácnosť majú jediný `HeroLedger` pre všetky šírky (staré desktopové bloky odstránené), všetky hero karty majú vzhľad z mobilu (suma jednou farbou, čísla s deliacimi čiarami). Rozloženie podľa šírky karty (`@container` na `.hero-ledger-box`, od 680 px): široká karta = čísla vpravo od sumy a vety, pás pod celým riadkom; úzka (mobil, úzky desktop) = pás a čísla pod sumou
- **Hero karty na mobile (HM, 2026-12-09)**: suma jednou farbou (centy menšie), Príjmy / Fixné / Domácnosť majú `HeroLedger`: veta pod sumou, pás o mesiaci a riadok čísel ako na výpise (bodky = časti pásu). Sporenie má len vzhľad riadku čísel cez CSS. **Variabilné (VH V1, 2026-12-10)**: do troch kategórií má každá svoje číslo; od štyroch dve najväčšie a tretie „Ďalších N“ so súčtom, ostatné sú v páse šedé dieliky (ľubovoľný počet sa zmestí). Ťuknutie na kategóriu ju vyberie; s vybraným čipom hero ukáže „X % z variabilných výdavkov“ a Transakcie / Denne / Najväčšia
- Prehľad na desktope (P1, majiteľ 2027-01-01): dva stĺpce [Zostatok | Bežné výdavky po dňoch] a pod nimi Rozpočet cez oba, tretí stĺpec Nadchádzajúce platby, Odhad, Výdavky podľa kategórie; Sporenie je nízky pás dole. **Nič sa nenaťahuje**: graf a kalendár majú v Moje aj Rodinné rovnakú veľkosť, dlaždice rozpočtu vždy rovnakú výšku; stĺpce dorovná počet platieb (`.ov` v `index.css`), malá medzera dole je lepšia než zväčšené karty. Platieb je vždy aspoň 4 a toľko, koľko sa zmestí (`usePaymentsThatFit`), **výhradne zo zvoleného mesiaca** (majiteľ): najprv tie, čo prídu, pod nimi už zaplatené, nikdy nie ďalší mesiac; „Do konca mesiaca“ ráta len bežiaci. Koláč má stálu veľkosť a len použité kategórie. „Ako to vychádza“ sa na desktope otvára nad kartami (`floating`). Mobil má jeden stĺpec

### Hlavné menu
- Desktop (lg+): pilulky hore v `Topbar` (NV 2026-12-30, majiteľ vybral menu hore; bočný panel `AppNav` zrušený). „Výdavky“ sú aktívne na Variabilné / Fixné / Kategórie, medzi nimi prepína `ExpenseTabs`: na desktope vedľa nadpisu v `Topbar` (S1, 2027-01-01), na mobile pod ním. Nastavenia a Hľadať sú ikony vpravo
- Mobile: spodná plávajúca lišta (`BottomNav`), pri skrolovaní nadol sa zmenší (majiteľ to chce zachovať)

### Veľkosť písma
- Najmenej **13 px** (B7, 2026-12-22). Výnimky: popisky spodnej lišty, tabuľka v Ročnom na mobile, slogan pod logom a prepínač Mesačne / Ročne vo Fixných (12 px), iniciály v malých avataroch

### Farby a pozadie
- **Pozadie (NV, 2026-12-30)**: jednoliate, bez zrna a prechodov; vlastné pozadie z Nastavení ho prepíše (`utils/theme.ts`)
- Pozadie stránky a farby všeobecne: tokeny `--aurora-bg` / `--aurora-bg-image` a ostatné `--aurora-*` z `src/index.css` (dark aj light), nie hardcoded hex

### Dashboard — sekcie
Pevné detaily jednotlivých sekcií sa tu nevedú (zastarávali) — zdroj pravdy je `src/pages/Dashboard.tsx`. Poradie: desktop 1. stĺpec zostatok → dni, 2. rozpočet → graf kategórií, 3. sporenie → odhad → platby. Mobil zostatok → 4 platby (len daný mesiac) → rozpočet → odhad → sporenie → `CategorySummaryCard` → zbalené dni.
- **Usporiadať Prehľad (2026-12-30, desktop P2 2027-01-01)**: ukladá sa v zariadení, zvlášť pre mobil a počítač (`utils/overviewLayout.ts`, `finvu_overview_phone` = poradie, `_desktop` = tri stĺpce + `budgetTop` + skryté). Mobil: panel zdola so šípkami (`OverviewArranger`). Desktop (lg+): panel nad kartami s tými istými tromi stĺpcami (`OverviewBoard`), karta sa ťahá aj medzi stĺpcami (aj klávesnicou), oko ju skryje, „Predvolené“ vráti pôvodné rozloženie; Rozpočet je cez dva stĺpce, ide len nad ne alebo pod ne, Sporenie ostáva dole. Nová karta = doplniť `OVERVIEW_CARDS`, `defaultDesktop`, názov a obe mapy v `Dashboard.tsx`
- **Zostatok (`BalanceCard`)**: prepínač Všetko / Výdavky / Príjmy, 6 mesiacov stĺpcov (`/transactions/series`, `utils/balanceChart.ts`; ťuknutie otvorí mesiac), dole príjmy / výdavky / úspora. Bežiaci mesiac sa neporovnáva s celým minulým, ukáže len jeho súčet. Tvary mesiacov `t.dashboard.monthsIn` / `monthsLower`
- **Otvorená karta sa ukáže celá** (majiteľ 2027-01-01): Odhad, Najviac míňate na, Bežné výdavky po dňoch, Tempo mesiaca a v Domácnosti Rozdelenie výdavkov a Pridať ďalšiu spoločnú po ťuknutí posunú stránku tak, aby boli celé nad spodnou lištou (`useReveal`, `Reveal`)
- **Skladacie karty na mobile** (kategórie, bežné výdavky po dňoch): celý riadok s nadpisom otvára aj zbaľuje, stav ukazuje šípka (`FoldHead`). Žiadne odkazy „Všetky kategórie“ / „Zobraziť menej“
- **Rozpočet (`BudgetAttentionCard`, 2026-12-30)**: hore, koľko ostáva, pás minutého, „minuté / limit“ a suma na deň (bez fixných platieb, ktoré ešte len prídu, `fixedToCome`). Spoločné kategórie sa merajú míňaním celej rodiny aj v pohľade Moje (limit je spoločný); tam nadpis hovorí o rodine a pás delí sumu podľa členov (`split`). Vlastné a spoločné kategórie sa nikdy nesčítajú: Moje má dve časti (`BudgetPart` own / shared), Rodinné len spoločné. Žiadne vysvetľujúce vety (majiteľ: zbytočne veľa textu); tempo (`utils/budgetPace.ts`) hovorí len štítok v rohu. Všetky kategórie vyzerajú rovnako, najhoršie prvé: na mobile krúžky (karta má ostať krátka; pod názvom koľko ostáva, mínus = nad limitom), na desktope dlaždice s pásom (`CategoryTiles`). Ťuknutie otvorí kategóriu v Kategóriách, posunutú do stredu, bez rámu
- **Rozpočet na desktope (B2, majiteľ 2027-01-01)**: v Moje majú obe časti to isté rozloženie: nízko suma, vedľa nej pás, členovia v jednom riadku, pod tým dlaždice v dvoch stĺpcoch. Dlaždice sa nikdy nenaťahujú, všetky majú rovnakú výšku
- **Nad limitom je kategória až od centa navyše (majiteľ 2027-01-01)**, všade: `budgetLevel` / `isPastLimit` / `leftOf` (`utils/budgetLevel.ts`). Presne minutý limit je „ostáva 0,00 €“ oranžovo. Súčty súm majú zlomky centov, nikdy ich neporovnávať s limitom priamo
- **Kategórie so sumou všade rovnako (`CategoryTiles`, `utils/categoryFigure.ts`, 2026-12-31, majiteľ)**: ako v Rozpočte, krúžky na mobile a dlaždice s pásom na desktope. Platí pre Kategórie (mobil; desktop má vlastné dlaždice `CategoryRow`), panel vo Variabilných, Fixné „Podľa kategórie“, Domácnosť (spoločné, rozdelenie člena krúžkami aj na desktope), Ročný a Uzávierku. S limitom farba podľa stavu a zostatok, bez limitu farba kategórie a podiel z celku, v Spoločných farby členov. Detail sa na mobile otvára pod radom krúžkov
- **Sporenie (`SavingsCard`)**: prvý nesplnený cieľ s rýchlym vkladom +50 / +250 (najviac do cieľa) a „Späť“ v toaste, ďalšie ciele po riadku
- **Sporenie, stránka (11, 2026-12-30)**: vklad priamo v riadku cieľa cez „+“ (sumy z `quickAmounts` + „Iná“, `useQuickDeposit` s „Späť“). Karta „Odporúčaný vklad“ zrušená, číslo ostáva v hero karte
- **Odhad (`ForecastCard`)**: jedno číslo, výpočet pod „Ako to vychádza“
- Graf kategórií (`CategoryDonutCard`): **každá kategória má vlastný dielik aj riadok, žiadne „Ďalšie“** (majiteľ 2026-12-22; podobné farby rozlíši `utils/distinctColors.ts`). Farba „o X dní“ jedným pravidlom `utils/countdown.ts`

### Responsive pravidlo
- Desktop (lg+): horné menu + viacstĺpcový grid
- Mobile: bottom pill nav, vždy 4 záložky Prehľad · Výdavky · ＋ · Príjmy · Viac (`utils/bottomNav.ts`); Domácnosť, Hľadať, Sporenie, Ročný a Nastavenia sú vo „Viac“. Aktívna záložka je tmavšia a tučná, „+“ je plný kruh v lište (plávajúci FAB bol odstránený 2026-12), single column. Záložka „Výdavky“ ide rovno na variabilné výdavky; medzi Variabilné / Fixné / Kategórie sa prepína pásom `ExpenseTabs` nad stránkou. „+“ na stránkach s vlastným formulárom (Príjmy, Variabilné, Fixné, Kategórie) otvorí ten formulár cez `requestPageAdd()` / `usePageAdd`, inde zdieľaný formulár v `GlobalFAB` s prepínačom typu. Toasty (`.toast-stack`) sú na mobile nad spodnou navigáciou

### Topbar
- Riadok 1: logo, menu (lg+), vpravo Nastavenia (lg+), Hľadať, téma, notifikácie, avatar
- Riadok 2: jediný `h1` stránky (Prehľad: pozdrav a dátum), mesiac (ťuknutie otvorí mriežku), Moje / Rodinné (Prehľad, Ročný; na Prehľade je mesiac vľavo a prepínač na pravom okraji, nikdy nie tesne vedľa seba, majiteľ 2026-12-30) a Pridať (lg+; na stránke s vlastným formulárom pridáva len jej typ, `addHere` v `App.tsx` je spoločné s „+“ na mobile). Stránky vlastný `h1` nemajú; výnimka sú podstránky Nastavení na mobile a Uzávierka
- Theme toggle: ☀️/🌙 button v Topbar (desktop aj mobile) — mení `data-theme` na `<html>` + localStorage

### Plynulosť (2026-12-30, schválil Peťo podľa mockupov)
- **Otvorenie**: `lib/fastStart.ts` pred prvým renderom vloží uloženú kópiu dát posledného účtu; `api/bootGate.ts` drží všetky requesty, kým server nepotvrdí reláciu (iný účet = kópia sa zahodí a appka sa načíta znova, 401 = login). Vložené dáta sú vždy označené ako neplatné, takže sa hneď obnovia; dovtedy je pri logu „Aktualizujem…“ (`UpdatingNote`)
- **Hlavička na mobile**: každá stránka má ako PRVÉ dieťa svojho scrollera `<PageHead summary={suma} />` (props `top` / `side` / `gap` = padding a medzera scrollera). Drží Topbar + ExpenseTabs, roluje sa s obsahom a nahradí ju jednoriadková lišta. Na desktope je Topbar v `App.tsx`. PageHead rieši aj vysunutie stránky a návrat na to isté miesto po Späť (`utils/scrollMemory.ts`). Nová stránka ho musí mať tiež
- **Stránky vopred**: nová stránka sa pridáva do `pages/lazyPages.ts` (`preloadable`), nie cez `lazy()` v App; poradie pre smer vysunutia je v `utils/pageOrder.ts`
- **Mesiace prstom**: farebná karta je v `<MonthSwipe>` (mobil, od okraja displeja 24 px sa neťahá); susedný mesiac načíta `useMonthPrefetch`
- **Uloženie hneď**: každý nový výdavok, príjem aj fixná platba ide cez `createNow` (stav `sending` v offline fronte) + `useInstantSave`: formulár sa zavrie, riadok sa rozsvieti, pri chybe sa formulár vráti vyplnený. Opakovaná položka, ktorej názov už v načítaných zoznamoch je (`utils/recurringNames.ts`), čaká na odpoveď servera, lebo ju môže odmietnuť (`RECURRING_NAME_EXISTS`); opakované nemajú „Späť“, zmazanie by zobralo celú sériu
- **Oznámenia**: jedna karta dole (`lib/toastGroups.ts`): správy bez tlačidla a úspechy sú ďalšie riadky; chyba a každé „Späť“ majú vlastnú kartu
- **Dopočítavanie sumy** vždy cez `<CountUp>`, nikdy `useCountUp` priamo v stránke (prekresľoval by sa celý zoznam). Veľký zoznam sa renderuje len pre jeden layout (`useIsDesktop`)
- **Ťuknutie odpovie hneď (2027-01-01)**: menu, mesiac a Moje / Rodinné idú cez `useInstant` (`useOptimistic` + `startTransition`): prepínač sa zmení v ďalšom snímku, stará stránka ostane, kým nie je nová pripravená. Nový prepínač stránky alebo obdobia rob rovnako; v `App.tsx` na klik použi `navigate`, nie `setPage`
- **Okná aj odchádzajú s animáciou**: `utils/dialogExit.ts` cez `useModalA11y`, netreba nič pridávať. Na mobile je pozadie okien bez rozmazania (`backdrop-filter` sa prekresľoval v každom snímku)
- **Rozbaľovanie**: každé tlačidlo s `aria-expanded` (bez `aria-haspopup`) v stránke má plynulý posun obsahu pod sebou (`utils/smoothFold.ts`). Malé menu: `.pop-in`, `.menu-in`
- Animácie obsahu cez Web Animations (`utils/slideIn.ts`): žiadny trvalý `transform` na predkoch dialógov s `position: fixed`

### Login/Register stránky
- Background: `var(--bg)` — NIE hardcoded `#0a0814` (kvôli light mode kompatibilite)
- Input polia: theme-aware — svetlé pozadie v light mode cez `inputStyle(focused, theme)` funkciu
- Theme toggle: `position: fixed, top: 16, right: 16` — dostupný pred prihlásením
- Language switcher (compact): `position: fixed, top: 16, left: 16` — vlajka + kód + chevron, dropdown `position: fixed`

### Zoznamy a formuláre transakcií
- **Desktopové rozloženie (2027-01-01, schválené podľa mockupov)**: od 1200 px má deň dátum a súčet vľavo a platbu v jednom riadku (`day-card`, `day-head`, `row-text`; L1: Variabilné, Hľadať, aktivita Domácnosti). Bočný stĺpec má všade 340 px (S1). Fixné: najbližšie platby a zaplatené vedľa seba (`pair-grid`, F1). Príjmy: karty Opakujúce a Jednorazové vedľa seba (I1), na mobile ostávajú dni pod nadpisom „Transakcie“
- **Deň ako jedna karta (NV, 2026-12-30)**: `DayCard` (`components/DenseList.tsx`), dátum hore v karte, riadky pod ním bez čiar. Príjmy (pod nadpisom „Transakcie“) a Variabilné; skupina s nadpisom je `SectionCard` (Fixné: zaplatené / čaká). Filtre kategórií sú vždy všetky viditeľné a zalamujú sa, bez „Ďalšie N“ aj bez posúvania do strany (majiteľ 2026-12-30: žiadne podčiarknuté odkazy); hero Príjmov je bez pásu, len čísla
- Riadky Príjmov / Variabilných / Fixných na desktope: suma pri pravom okraji (`.row-end` > `.row-amount`), úprava a zmazanie ju pri hover nahradia (`index.css`, `@media (hover: hover)`); avatar člena je pred sumou. `DayHeader` má rovnaký bočný padding ako riadky
- Formulár výdavku aj príjmu: suma → názov (`NameField`, „Za čo?“ / „Názov“, celá šírka) → návrh kategórie → kategórie → dátum. Rýchly zápis (N5) bol 2026-12-09 odstránený
- Formulár výdavku (8 a 9, 2026-12-30): polia sú v `ExpenseFields` + `utils/expenseForm.ts`, spoločné pre `GlobalFAB`, Variabilné a Hľadať. Pri písaní názvu sa ponúknu známe názvy (`nameSuggestions`), ťuknutie vyplní aj kategóriu. Vpravo hlavné „Uložiť“, vľavo „Uložiť a pokračovať“ (kým niečo chýba, je na jeho mieste nápoveda, žiadny riadok navyše): okno ostane, dátum a štítok tiež, hore je zoznam pridaného so súčtom, bez toastu (zakryl by číselník)
- **Tempo mesiaca (`MonthPaceCard`, 2026-12-30)**: Variabilné, na mobile pod hero, na desktope hore v pravom paneli (340 px). Minuté po dňoch oproti minulému mesiacu alebo priemeru 3 mesiacov k rovnakému dňu (`utils/monthPace.ts`); minulý mesiac sa porovnáva celý. Riadi sa zvoleným čipom kategórie, výdavky s neskorším dátumom sa ešte nerátajú. Mesiac bez výdavkov alebo sledovaný len sčasti sa neporovnáva; keď nie je s čím, karta sa neukáže
- **Mobil, zoznamy (M1–M10, majiteľ 2027-01-01)**: dni každého zoznamu sú v jednej karte s čiarou medzi nimi (`.day-list`: Príjmy, Variabilné, Hľadať, aktivita Domácnosti); čipy kategórií sú v jednom riadku a posúvajú sa do strany (`.chip-row`). Variabilné: ceruzka vedľa čipov zapína označovanie, rovnaká ako v Kategóriách aj na desktope; dlhé podržanie riadku (`useLongPress`) spustí označovanie s tým riadkom. Tempo mesiaca je na mobile zbalené na jeden riadok, kým ho človek neotvorí. Hľadať má mesiac ako nadpis raz. Fixné: zaplatené bez fajky, Fixné a variabilné ako pás. Kategórie: pod pásom Limit / Ostáva / Nad limitom. Sporenie: nasporené vľavo, chýba vpravo, pod tým termín a suma mesačne. Ročný: zaujímavosti v riadkoch, tabuľka posledné tri mesiace + „Ukázať celý rok“. Uzávierka: predchádzajúci mesiac pod číslom, platby bez kategórie len keď sú. Desktop týchto stránok sa nezmenil
- Príjmy: karta „Rok“ bola odstránená (RK 2026-12-09, opakovala hero; súčet roka je tretie číslo v hero). Karta „Zdroje príjmov“ bola odstránená
- Hľadať (7, 2026-12-30): pole, jeden riadok Všetko / Tento mesiac / Filtre (počet zapnutých), ostatné filtre sú pod „Filtre“ na všetkých šírkach. Karta „Spolu“ má súčet, počet a priemer všetkého nájdeného (`sums` z `GET /transactions`), nie len načítanej strany; opakované riadky a prevody v nej nie sú. Ťuknutie na vlastný riadok otvorí úpravu (`EditTransactionDialog`), opakovaný ide na svoju stránku, riadky iných členov sa neotvárajú. Štítky len ak nejaké existujú. Posledné hľadania sa neukladajú (majiteľ nechce)
- Kategórie: súhrn navrchu počíta spoločné kategórie za celú rodinu (rovnako ako karty), vlastné len tebe

### Ročný prehľad
- Desktop (R1, 2027-01-01): rok a export sú v riadku s nadpisom (portál do `shell.headSlot`), tabuľka sa natiahne po spodok pravého stĺpca
- Jedna karta „Rok 2026“ (R1, 2026-12-09): 4 čísla (Príjmy, Výdavky, Rozdiel, Úspora) a v decembri a januári pod čiarou zaujímavosti roka (`YearRecapTiles`, úspora sa neopakuje); vpravo hore rozsah mesiacov, ak nie je celý rok
- Graf začína prvým sledovaným mesiacom a ide do decembra (12, 2026-12-30): stĺpce mesiacov sú tlačidlá (R2), klik vyberie mesiac (ostatné stlmené, súhrn nad grafom, zvýraznený riadok tabuľky), druhý klik alebo Esc výber zruší. Mesiac aplikácie sa nemení. Na desktope stačí prejsť myšou (rovnaké zvýraznenie, po odchode zmizne), klik ho podrží

### Ročný prehľad — export
- „Exportovať ▾“ ponúka PDF report (A4: hlavička Rodina/meno · rok, 4 čísla, graf mesiacov, tabuľka mesiacov, kategórie s %) a CSV ako predtým. PDF robí `lib/annualPdf.ts` v prehliadači (jsPDF + Roboto načítané až pri exporte), rešpektuje Moje / Rodinné. Vložené písmo nemá znak „−“ (U+2212), v PDF sa píše „-“

### CsvImportModal
- Podporované banky: Revolut, Tatra banka, SLSP, mBank, 365.bank, Vlastný CSV
- 365.bank: semicolon delimiter, stĺpce `Dátum`/`Popis`/`Suma`/`Mena`/`Zostatok`
- Dostupný v: Príjmy, Variabilné výdavky, Fixné výdavky

### Kategórie
- Desktop header button: `Pridať kategóriu` (BEZ leading `+` — `Plus` ikona ho už zobrazuje)
- Vzhľad z mockupu „Vylepšenia“ (2026-12-30): hero má sumu, „z limitu · ostáva“ a pás delený farbami kategórií. Prepínač Kategórie / Štítky (príjmy kategórie nemajú, staré príjmové sa len nezobrazujú), výdavky v dvoch skupinách (nad limitom alebo tesne pod ním, v limite), na mobile krúžky, na desktope dlaždice `CategoryRow` so stavom v eurách (`CategoryGroup`). Ťuknutie rozbalí detail (členovia, podiel, suma na deň) s „Transakcie“ (Hľadať podľa názvu kategórie, `SEARCH_TEXT_KEY`) a „Upraviť“. Desktop: detail pláva nad dlaždicami a nesmie ich posunúť (`placeDetail`, `useDismiss`), dlaždice v mriežke, nad limitom / tesne pod ním zafarbené
- Ceruzka vedľa prepínača = usporiadanie: označenie viacerých (`BulkBar`) a presúvanie za úchytku (`ArrangeCategoryRow`), na desktope v rovnakej mriežke ako kategórie (K1, 2027-01-01). Prepínač Mriežka / Zoznam a mazanie potiahnutím zanikli, maže sa vo formulári alebo hromadne
- `auto_limit` kategórie: budget limit sa auto-prepočíta keď sa zmení fixný výdavok s touto kategóriou

### Domácnosť
- Mobil (M8): členovia sú v jednej karte (rozdiel, príjmy, výdavky, rozdelenie po ťuknutí), pod ňou ostáva Podiel členov s oboma riadkami (majiteľ ho chce na jednom mieste), aktivita ukáže tri dni a staršie po ťuknutí
- Rozdelenie výdavkov: na desktope sa rozbalí a zbalí všetkým členom naraz (majiteľ 2027-01-01: karta vedľa sa inak len natiahne), na mobile každému zvlášť
- Desktop (D1, 2027-01-01): vľavo členovia a aktivita, vpravo lepkavý stĺpec (`hh-side`, `useStickySide`): najprv Podiel členov, pod ním Spoločné kategórie (majiteľ: kategórií môže byť veľa)
- Názov domácnosti sa zobrazuje s prefixom `"Rodina "` — napr. `"Rodina Bližňákovcov"`
- Hero: „Rodina X · Zmena v decembri“, čísla Príjmy / Výdavky / Členovia; riadok „Od začiatku sledovania“ odstránený (2026-12-09, bol to Celkový zostatok pod iným názvom)
- Default dashboard view: `family` keď `householdEnabled === true` a nie je uložená preferencia
- Spoločné kategórie (`SharedCategoriesCard`, mockup „Vylepšenia“ 2026-12-30): jedna karta namiesto veľkých dlaždíc. Hore koľko ostáva zo spoločných limitov a kto koľko minul, pod tým kategórie ako krúžky / dlaždice (`CategoryTiles`) delené farbami členov. Ťuknutie otvorí sumy členov a „Zrušiť zdieľanie“ (potvrdzuje sa), ďalšie sa pridávajú z rozbaľovacieho „Pridať ďalšiu spoločnú“. Desktop: karta stojí v bočnom stĺpci, súhrn nad dlaždicami
- Aktivita: celý zvolený mesiac podľa dátumu platby (nie času zápisu), jeden stĺpec, ďalších 50 položiek sa načíta pri posune (`GET /api/households/:id/activity?limit&offset`, max 50); čas zápisu („pred 3 h“) len pri položkách zapísaných dnes. Čipy Všetci · člen filtrujú len zoznam, súčty nie. Desktop má vpravo lepkavú kartu mesiaca s výdavkami každého člena

### Uzávierka mesiaca
- `pages/MonthClose.tsx` + `hooks/useMonthClose.ts` (vlastné čísla): na desktope dva stĺpce (výsledok + porovnanie s mesiacom predtým + bez kategórie | nad limitom; U1, 2027-01-01)
- Otvára sa z notifikácie pri zvončeku. Pás „Uzavri mesiac“ na Prehľade majiteľ zrušil (2027-01-01), nevracať

## Known patterns & conventions
- **Zvolený mesiac platí len na stránke, kde bol vybraný** (`monthPick` v `App.tsx`): po prechode na inú stránku aj späť je vždy aktuálny mesiac (majiteľ 2026-12-09). Obnovenie stránky vybraný mesiac (a rok v Ročnom) nechá, nové otvorenie appky začne aktuálnym (`utils/viewPick.ts`, sessionStorage, 2027-01-01). Výnimka: Uzávierka → „Otvoriť mesiac“ otvorí uzavretý mesiac na Prehľade (`onMonthChange(m, y, 'dashboard')`)
- **Pozdrav na Prehľade**: ráno / popoludnie / večer; od 18:00 do rána „Dobrý večer“ („Dobrú noc“ je rozlúčka, kľúč `greetingNight` zrušený). Čiarka pred menom je správne (oslovenie)
- **Klávesové skratky** (zoznam aj v palete Ctrl K): N nový výdavok, P nový príjem, / Hľadať (Topbar). Mimo textových polí a otvorených dialógov. Mesiac sa šípkami neprepína
- **Okná (audit 2026-12-28)**: jeden základ pre všetky: `.dlg-overlay` > `.dlg` (index.css, na mobile panel zdola) + `DialogHeader` + `useModalA11y`. Formuláre `CompactModal`: posúva sa len telo, číselník a tlačidlo Uložiť ostávajú vždy viditeľné. Tlačidlo Späť v prehliadači a gesto späť zatvorí okno, nie stránku (`utils/modalHistory.ts`, zapína ho `useModalA11y`). Na mobile sa každé zatvárateľné okno dá zavrieť potiahnutím nadol (`utils/sheetSwipe.ts`, tiež cez `useModalA11y`; dlhý obsah sa najprv posunie na začiatok)
- **Import CSV vo formulári**: `CompactModal` `onImportCsv` pridá ikonu do hlavičky; v edit mode vždy `undefined`. Najprv zavrieť okno, CSV otvoriť po 150 ms
- **Výber kategórie** (`CategoryPicker`): v riadku je vždy celý počet kategórií (`utils/chipWidth.ts`), posúva sa po celých; „Všetky“ rozbalí mriežku
- **Import CSV button — desktop**: outlined style — `height: 40px`, `padding: 0 20px`, `borderRadius: 12px`, `border: 1.5px solid var(--violet)`, `background: transparent`, hover `rgba(124,58,237,0.08)`. Same height as primary Pridať button.
- **Import CSV button — mobile**: removed from header row entirely. Accessible via the add form's header icon when user taps the bottom-nav „+“.
- **Header row — mobile**: Income, VariableExpenses, FixedExpenses pages use `className="hidden lg:flex"` on the header row — completely hidden on mobile. The bottom-nav „+“ handles add, the form header handles Import CSV.
- **dashView default**: initializes from `localStorage || 'family'`. Force-reset to `'personal'` only fires after `!isLoading && user && !householdEnabled` — never before user data is loaded. Complementary effect sets `'family'` when household becomes enabled and no saved preference exists.
- **Pie chart interaction**: outer `pieChartCard` div has `onClick={() => { setClickedIndex(null); setLegendHoverIndex(null) }}`. Pie wrapper stops propagation. Three states: `activeIndex` (pie hover), `legendHoverIndex` (legend hover), `clickedIndex` (locked click). Effective display index = `clickedIndex ?? legendHoverIndex ?? activeIndex`. Legend items highlight on hover AND click. Segment expands for all three states via `activeShape={renderPieShape}`.
- **Settings useEffect**: NEVER call `html.setAttribute('data-theme', ...)` in Settings mount useEffect. Theme is managed by App.tsx IIFE on load and Topbar/Login `toggleTheme`. Settings only applies compact mode on mount.
- **Profil (`pages/Profile.tsx`, 2026-12-30)**: musí sa na mobile zmestiť na jednu obrazovku bez posúvania (majiteľ: bol zbytočne dlhý). Karta s fotkou, menom, e-mailom a „289 transakcií od 1. 4. 2026“; jedna ceruzka otvorí meno, fotku aj farby monogramu. Úspechy v jednom rade ikon, pod nimi veta o vybranom (na začiatku najbližší neodomknutý) aj s tým, koľko chýba (`progress` z `GET /api/achievements`: séria, najviac za deň, dni od registrácie). Riadky Krajina / Domácnosť / Odhlásiť sa; Bezpečnosť a Dáta a záloha sú len v Nastaveniach. Desktop: okno 460 px
- **Nastavenia (NV, 2026-12-30)**: čiernobiely zoznam sekcií v skupinách Aplikácia / Peniaze / Účet (`SectionRow` so stavom v druhom riadku), na mobile zoznam → detail so šípkou späť, na desktope zoznam vľavo a detail vpravo. Majiteľ nechce pilulky sekcií, dlaždice, farebné ikony ani meno používateľa. Riadky `SettingRow` / `ChevronRow`, voľby `SegControl`, výbery `SettingSelect` / `SettingsDropdown` (`pages/settings/ui.tsx`).
- **MutationObserver for theme reactivity**: ExpenseHeatmap, Settings theme state, and Topbar theme state all use `MutationObserver` on `document.documentElement` watching `data-theme` attribute to stay in sync when theme changes from another component.
- **Login/Register light mode**: background uses `var(--bg)` not hardcoded `#0a0814`. Input styles use theme-aware colors via `inputStyle(focused, theme)` function. Google button background/color also theme-aware.

## Modules
- **BottomSheet** (`components/BottomSheet.tsx`): props `open`, `onClose`, `title`, `children`; na mobile sa dá stiahnuť nadol, na desktope okno v strede

- Panel notifikácií (N1, 2027-01-01, `.bell-*`): neprečítané majú podklad, prečítané nie; bez farebných čiar, bodiek a deliacich liniek, číslo na zvončeku nebliká
- Topbar má `NotificationCenter` ako self-contained komponent (vlastný state, vlastné API volania)
