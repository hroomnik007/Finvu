# Finvu 2026 v3 — CLAUDE.md

## Povinné pravidlo pre každý prompt
Na začiatku každého promptu si prečítaj tento CLAUDE.md súbor celý, pred tým ako začneš akúkoľvek prácu. Toto zabezpečí že poznáš aktuálnu štruktúru projektu, konvencie a gotchas bez toho aby si musel hľadať súbory manuálne.

---

## O projekte
PWA aplikácia na sledovanie rodinných financií. Mobile-first, privacy-first.
Inšpirovaná Monarch Money. Hostovaná na `pedani.eu` (Hetzner CX23).
Aktuálna verzia: **Finvu 2026 v3**, vizuál je Aurora design system: CSS premenné `--aurora-*` v `src/index.css`. Fonty (`@theme` v `index.css`): DM Sans (`--font-sans`, základný text), DM Mono (`--font-mono`), Outfit (`--font-outfit`) a Manrope (`--font-manrope`) pre Aurora komponenty, Plus Jakarta Sans (`--font-landing`) pre landing. Fonty sú **self-hosted** (`src/fonts.css` + `src/assets/fonts/*.woff2`, latin + latin-ext) — nepridávať Google Fonts, CSP ich nepovoľuje.

## Tech Stack

### Frontend
- React 19 + TypeScript 6 (frontend) / TypeScript 7 (backend) + Vite 8; presné verzie sú v `package.json`
- Tailwind CSS 4 (Vite plugin)
- Recharts — grafy
- Vite PWA Plugin + Workbox — offline/PWA
- jsPDF + xlsx + papaparse — export (PDF, XLSX, CSV)
- CSV import: Revolut, Tatra banka, SLSP, mBank, 365.bank (via CsvImportModal)
- i18n — SK / CS / PL / HU / EN (5 jazykov, auto-detekcia pri prvej návšteve)

### Autentifikácia
- WebAuthn (passkeys) — predvolene vypnuté (`PASSKEYS_ENABLED`, routes vracajú 410)
- Google OAuth
- PIN login
- JWT — Bearer token v pamäti (nie localStorage)
- Refresh token — httpOnly cookie
- Token refresh queue pre súbežné 401 requesty

### Dátová vrstva
- REST API cez axios (`src/api/client.ts`)
- Backend: `https://api.pedani.eu` (Hetzner CX23)
- Dev: `http://localhost:3001` (VITE_API_URL env)

## Štruktúra projektu
Pevné počty súborov sa tu nevedú (zastarávali) — aktuálny stav zisti cez `ls`.
```
finance-tracker/src/
├── api/          # axios klient (client.ts: interceptory, token refresh) + jeden modul na oblasť
│                 # (auth, transactions, allTransactions, categories, savings, households, admin, …)
├── components/   # zdieľané React komponenty (GlassCard, HeroCard, CategoryDonutCard, BottomSheet, …)
├── pages/        # jedna stránka na route/sekciu
├── hooks/        # custom hooky
├── context/      # React kontexty (Auth, Settings, PinLock, …)
├── i18n/         # preklady sk/en/cs/pl/hu + index.ts
├── types/        # TypeScript typy
└── utils/        # pomocné funkcie (format.ts, parsery CSV výpisov, …)
```

## Auth flows (implementované)
- login / register / logout / refreshToken / getMe
- verifyEmail / forgotPassword / resetPassword
- googleLogin / pinLogin / savePin / deletePin
- adminLogin
- WebAuthn register + authenticate (options + verify)
- updateAvatar / updateWeeklyEmail / updateUserSettings
- deleteAccount

## Internacionalizácia (i18n)

- **5 jazykov**: SK (primárny), CS, PL, HU, EN
- **Súbory**: `finance-tracker/src/i18n/{sk,en,cs,pl,hu}.ts` (5 súborov)
- **Štruktúra**: všetkých 5 súborov musí mať **identickú štruktúru** zodpovedajúcu `typeof sk` — TypeScript to vynucuje cez `satisfies`
- **Hook**: `useTranslation()` vracia `{ t: Translations }` — `t` je priamy objekt SK/CS/PL/HU/EN podľa aktívneho jazyka
- **Auto-detekcia**: pri prvej návšteve sa jazyk deteguje z prehliadača (i18next-browser-languagedetector alebo `navigator.language`)
- **Uloženie preferencie**: jazyk sa ukladá do DB (`users.language`, migrácia 014) aj do `localStorage`
- **Language switcher**: `src/components/LanguageSwitcher.tsx` — 2 varianty:
  - `compact` — na Login/Register stránke (top-right, tmavé sklo, zobrazuje vlajka + kód + chevron)
  - `full` — v Settings → Financie → Jazyk (celá šírka, zobrazuje vlajka + celý názov)
  - Dropdown používa `position: fixed` s `getBoundingClientRect()` aby unikol `overflow: hidden` z `SectionCard`
- **Tagline na Login stránke**: `{t.nav.appTagline.toUpperCase()}` — nie hardcoded string

## Príkazy
```bash
cd finance-tracker
npm run dev       # dev server → http://localhost:5173 (API → localhost:3001)
npm run build     # produkčný build
npm run preview   # preview buildu
```

## Deployment
- Frontend: statický build na serveri (nginx), nasadzuje GitHub Actions
- Backend: Hetzner CX23, `https://api.pedani.eu`
- **Produkčné nasadenie robí výlučne GitHub Actions** (`.github/workflows/deploy.yml`, popis v `DEPLOYMENT.md`) po pushi na `main`: job `lint` (ESLint, typecheck, testy, npm audit, kontrola schémy) a potom `deploy-frontend` (ak sa zmenilo `finance-tracker/**`) a `deploy-backend` (ak sa zmenilo `backend/**`). Workflow sa dá spustiť aj ručne (`workflow_dispatch`)
- `deploy.sh` v root adresári je len ručná záloha pre prípad, že GitHub Actions nie sú dostupné. **`deploy.sh` ani iné nasadzovacie skripty sa nespúšťajú proti produkcii bez výslovného pokynu majiteľa**
- Konfigurácia nginx (`nginx/*.conf`) sa cez CI nenasadzuje (pozri `DEPLOYMENT.md`)

## Databázové migrácie

Migrácie sú číslované SQL súbory v `backend/migrations/` (posledná v čase písania je 042; vždy over cez `ls backend/migrations`), spúšťa ich `backend/src/scripts/migrate.ts` (`npm run db:migrate`) pri každom deployi v GitHub Actions. Nová migrácia = **ďalšie číslo** za poslednou a patrí **len do `backend/migrations/`**. `backend/drizzle/` je zmrazená pôvodná schéma (len pre prázdnu databázu cez `npm run db:setup`) — **nič do nej nepridávať**. CI overuje, že schéma postavená od nuly zodpovedá `backend/src/db/schema.ts` (`npm run db:check-schema`).

**Spustenie migrácií v produkcii** (vnútri Docker kontajnera):
```bash
docker exec finance-tracker-repo-backend-1 node dist/scripts/migrate.js
```
- Migrácie musia byť **skopírované do produkčného Dockerfile stage** (COPY migrations) — inak nie sú dostupné v kontajneri
- Len GitHub remote (`origin`) je relevantný pre server-side git operácie — Gitea je LAN-only a server ho nedosiahne

## Pravidlá pre Claude

## Modul Sporenie

- **API endpointy**: `GET/POST /api/savings`, `PATCH /api/savings/:id`, `DELETE /api/savings/:id`
- **Pozastaviť/Obnoviť**: `PATCH /api/savings/:id/pause` a `/resume` — nastavujú `paused` boolean v DB
  - **Finvu nerobí automatické prevody ani pripomienky** (S1/S2 2026-12-09): „Treba mesačne“ = zostáva ÷ mesiace do termínu (`goalMonthly`), len informácia; po termíne sa nepočíta, cieľ dostane štítok „Termín uplynul …“. Žiadne texty typu „automaticky“, „Mesačný prevod“, „Pripomienka“
  - UI: štítok „Pozastavené“ v riadku cieľa aj v detaile; tlačidlo prepína medzi `Pozastaviť`/`Obnoviť`
- **Stránka (S1 A)**: hero (odložené „z X“, Odporúčaný vklad v mesiaci, Zostáva, lišta pod celým riadkom), karta „Ciele“ s riadkami (ikona, názov, stav, lišta, „X z Y · chýba Z“, vpravo „Treba mesačne“ len pri budúcom termíne) a tlačidlom Nový cieľ; desktop vpravo 300 px (`.savings-layout`): „Odporúčaný vklad v decembri“ (súčet cieľov s budúcim termínom, nie pozastavených ani splnených) a „Posledné vklady“ zo všetkých cieľov
- **Detail (S2 A)**: suma „z X“ + lišta + „% · zostáva“, modré Vložiť, textové Upraviť / Pozastaviť / Zmazať, „Plán“ (Cieľová suma, Termín, Treba mesačne), „Vklady“. Mobil: panel zdola (`.savings-sheet`)
- **Deep link**: otvorenie detailu cieľa zapíše `#sporenie?id=GOAL_ID` do URL
  - F5 / zdieľanie URL: `useEffect` v `SavingsPage` pri načítaní goals skontroluje hash parameter `?id=` a auto-otvorí detail
  - `App.tsx → getPageFromHash()` stripuje query params (`split('?')[0]`), takže `#sporenie?id=X` zostane na savings stránke
- **SavingsDetailModal**: `maxHeight: 90svh` (iOS safe area), `WebkitOverflowScrolling: touch`, bottom padding `env(safe-area-inset-bottom)`
- **Hook**: `useSavings` — exportuje `{ goals, addGoal, updateGoal, deleteGoal, pauseGoal, resumeGoal, reload }`
- **Spoločný cieľ (N4, migrácia 042 `savings_goal_members`)**: vlastník pozve člena **svojej domácnosti** (`POST /api/savings/:id/members`), pozvaný dostane notifikáciu (`savingsInvite`, prvá vo feede; klik otvorí Sporenie s kartou pozvania `GoalInvites`). Prijať (`POST /:id/accept`) mu zapne `savings_enabled`; Odmietnuť (`/decline`) pozvanie zmaže. `GET /api/savings` vracia vlastné aj prijaté ciele s `role` (owner/member) a pri zdieľaných `owner`, `members`, `contributions`
  - Člen vidí cieľ a vkladá; upraviť, pozastaviť a zmazať smie len vlastník (403). Každý maže len svoje vklady. Vklad znižuje zostatok toho, kto ho vložil (`savings_deposits.user_id`). Opustiť / zrušiť pozvanie = `DELETE /:id/members/:userId`; vklady v cieli ostanú
  - Cudzí cieľ = 403, neexistujúci = 404 (test `accessControl` to vyžaduje)
  - UI: štítok „Spoločný“ v riadku cieľa, v detaile blok „Spoločné sporenie“ (`components/SharedGoal.tsx`: ľudia, kto koľko vložil, Pozvať / Zrušiť / Opustiť cieľ), vo Vkladoch meno vkladateľa. Mená sa neskloňujú (tlačidlo „Danka Pozvať“, toast „Pozvanie odoslané: Danka“)
  - Vlastník odoberie aj člena, ktorý prijal („Odobrať“ s potvrdením, SC1)
  - Domácnosť má kartu „Spoločné ciele“ (N5, `SharedGoalsCard`) len ak existuje cieľ s prijatým členom; pás po členoch vo farbách Domácnosti (ty modrá, ostatní z palety), ťuknutie otvorí cieľ (`#savings?id=`; App prepíše hash len pri zmene stránky, aby sa `?id=` nestratil)
  - Záloha nesie len vlastné vklady vo vlastných cieľoch

## Modul Kategórie

- **auto_limit**: boolean stĺpec na `categories` — keď `true`, budget limit kategórie sa automaticky vypočítava zo sumy fixných výdavkov priradených tej kategórii
- Prepočítava sa pri každom vytvorení / aktualizácii / zmazaní fixného výdavku
- Ak používateľ nastaví manuálny limit na kategórii s `auto_limit = true`, dostane varovanie
- **Spoločná kategória (`shared`)** s fixnými výdavkami ktoréhokoľvek člena: limit = súčet aktívnych fixných výdavkov domácnosti + spoločná rezerva (`limit_reserve`, pri úprave sa prepíše na všetkých zdieľaných kópiách). API vracia pri zdieľaných kategóriách `sharedFixedTotal` (len súčet) a `sharedReserve`; UI vtedy namiesto limitu upravuje rezervu. Bez fixných výdavkov platí ručný limit (najvyšší z limitov členov)

## Opakované položky a zostatok (pravidlá výpočtu)

- **Séria** = používateľ + typ + `description` (fixný výdavok má v popise JSON `{l,n,d}`, opakovaný príjem čistý názov). Druhú bežiacu položku s rovnakým popisom server odmietne (`409 RECURRING_NAME_EXISTS`); po ukončení série sa dá založiť znova až od mesiaca, v ktorom už neplatí
- **Kedy sa započíta**: fixný výdavok od dňa splatnosti (`d`), opakovaný príjem od dňa výplaty (deň z dátumu riadku, `recurringDay` v `backend/src/lib/recurring.ts`). Minulý mesiac celý, budúci vôbec. Zmena ceny zachová deň v mesiaci
- **„Dnes“ na serveri** je vždy `appToday()` (`lib/localDate.ts`, Europe/Bratislava), nie `new Date()`
- **Celkový zostatok** = `users.opening_balance` (Nastavenia → Financie) + kumulatívny tok od začiatku sledovania. Začiatok sledovania smie byť aj pred registráciou (import starších výpisov ho sám posunie); odznak „Veterán“ sa počíta z `created_at`
- **`updateSchema` transakcie nesmie dediť `default` z `createSchema`** (zod 4 aplikuje default aj vo voliteľnom poli; úprava bez `isFixed` vtedy menila fixný výdavok na jednorazový, opravené migráciou 039)
- Automatický limit kategórie sa prepočíta aj pri prvom načítaní kategórií v novom mesiaci (`refreshLimitsForNewMonth`)
- **Štvrťročné / ročné fixné výdavky**: v JSON popise navyše `p` (3 alebo 12) a `m` (mesiac platby 1–12); mesačná položka sa ukladá bez nich (popis = identita série, nesmie sa zmeniť). Počítajú sa celé v mesiaci platby a medzi tým vôbec (`occursInMonth` v `backend/src/lib/recurring.ts` aj `hooks/useFixedExpenses.ts`); stránka Fixné ukazuje mesačný priemer (`monthlyEquivalent`). Zoznam „teraz“ (`useFixedExpenses()` bez mesiaca) obsahuje aj položky mimo mesiaca platby, mesačný zoznam nie
- **Vklad do sporenia je prevod**: `savings_deposits` znižujú Celkový zostatok (v mesiaci vkladu, len v sledovaných mesiacoch), ale nie sú výdavok ani súčasť miery úspory; zmazaním vkladu alebo cieľa sa suma vráti

## Predplatné vo výpise (N1)

- Server (`lib/subscriptions.ts`, `GET /api/subscriptions/suggestions`) vracia `data` (opakované platby medzi variabilnými výdavkami, ktoré ešte nie sú fixné) a `priceChanges` (mesačný fixný výdavok, ktorého posledná platba vo výpise za tento alebo minulý mesiac má inú sumu, v rozmedzí polovica až dvojnásobok). Skryť = `subscription_dismissals` podľa obchodníka
- Karta `SubscriptionSuggestions`: Prehľad (osobný pohľad, len návrhy) a Fixné (aj zmeny ceny; „Upraviť sumu“ otvorí fixný výdavok s novou sumou od tohto mesiaca)

## Logo

- L1 (2026-12-09): tri zaoblené stĺpce v modrom štvorci (#4C8DFF → #1D4ED8), posledný zelený. `public/logo.svg` = `favicon.svg`; PNG ikony PWA a maskovacia (celá plocha, stĺpce zmenšené) sa generujú z neho. `theme_color` je navy #000D19

## Štítky (migrácia 040)

- **Štítky (N7)**: tabuľka `tags` (názov, farba, voliteľný `budget`), na transakcii `tag_id` (jeden štítok na riadok, `ON DELETE SET NULL`). API `GET/POST/PATCH/DELETE /api/tags`; zoznam nesie `spent` a `count` (výdavky so štítkom, celé obdobie). `GET /api/transactions?tag=` filtruje. Správa v Kategórie → Štítky (`components/TagsSection.tsx`), výber vo formulári výdavku (`TagPicker`), filter v Hľadať (odovzdanie cez `sessionStorage` `finvu_search_tag`)
- **Rozdelenie platby (N6) bolo 2026-12-09 na želanie majiteľa odstránené** (UI aj endpoint `POST /:id/split`). Stĺpec `split_group` ostáva v schéme a záloha ho prenáša (staré riadky, nič ho už nevytvára)
- Záloha (`lib/backup.ts`) nesie štítky (`data.tags`) a na riadkoch `tagId` + `splitGroup`; pri obnove dostanú nové id (skupina rozdelenia nové UUID), pri zlúčení sa štítok s rovnakým názvom použije znova. Staršie zálohy bez týchto polí sa obnovia ďalej (verzia formátu ostáva 1)

## Modul Profil

- **Jedna obrazovka (U12, 2026-12-09)**: mobil na celú obrazovku (okrúhle ← späť ako v Nastaveniach, F2), desktop okno 440 px (✕ v rovnakom kruhu). Úspechy sú riadok „Úspechy X z Y ▾“, **predvolene zbalený** (2026-12-10, aby bolo Odhlásiť vidieť bez posúvania); rozbalené sú všetky naraz, zalomené do riadkov, nezískané stlmené so zámkom (F1). Žiadne karty Profil/Účet/Úspechy, žiadny odznak ani karta „Pro“ (Finvu nemá platený plán)
- **Otvorenie (PR, 2026-12-09; desktop od 2026-12-10)**: profil vyrastie kruhom (`clip-path`, súradnice v rámci panela) z ťuknutej fotky v hornej lište a fotka doletí do stredu; ← / ✕ ho zavrie rovnakým pohybom späť. Fotka letí ako kópia nad panelom (`position: fixed`), lebo v orezanom paneli sa jej časť odrezala; ceruzka sa ukáže až po doletení. Desktop zároveň plynulo stmaví pozadie. Topbar posiela stred a veľkosť fotky (`ProfileOrigin`). „Obmedziť pohyb“ bez animácie. Na mobile bez stmaveného pozadia (`--profile-dim/--profile-blur`); neanimovať `opacity` obalu, zprůhľadní aj panel
- Hlavička: avatar, meno, e-mail, „sleduješ od …“ (+ „Rodina …“ s domácnosťou). Ceruzka pri avatare ukáže „Nahrať fotku“ a farby monogramu, inak sú skryté
- Štatistiky: transakcie, dni sledovania, úspechy X z Y (žiadne Úspory ani Séria)
- Meno sa upravuje priamo v riadku a ukladá hneď cez `PATCH /api/auth/settings` `{ name }` (2–100 znakov, inak `400 INVALID_NAME`)
- Bezpečnosť a Dáta sú len odkazy do Nastavení (`settings_open_section`), nie kópie. Predvolená stránka je v Nastavenia → Vzhľad (ukladá sa hneď; server prijíma aj `savings`)
- **Krajina**: SK, CZ, HU, PL, GB; stĺpec `users.country` (migrácia 041, null = ešte nevybraná, appka ukáže SK), ukladá sa hneď cez `PATCH /api/auth/settings` `{ country }` (iná hodnota sa ignoruje). Predtým sa neukladala vôbec
- **Telefón**: pole bolo odstránené z UI aj save logiky
- **Jazyk**: zmena jazyka v Settings ukladá preferenciu do DB (`users.language`)

## Onboarding

- **Celý onboarding je checklist „Prvé kroky“** na dashboarde (`components/FirstRunChecklist.tsx`, logika v `utils/firstRun.ts`). Žiadna blokujúca obrazovka, tutoriál ani bannery (zrušené 2026-11)
- Povinné kroky: príjem, výdavok, limit (odškrtávajú sa samé z dát). Nepovinné: šablóna rozpočtu (len kým je ponuka otvorená), dátum začiatku sledovania (otvorí okno v Dashboarde; bez neho platí deň registrácie), PIN (Nastavenia → Bezpečnosť cez `settings_open_section`), domácnosť
- Checklist sa skryje po splnení povinných krokov alebo zatvorení; vtedy sa zapíše `user.onboarding_complete` (DB) a ponuka šablóny zmizne
- **Budget template**: výber šablóny **nahradí** existujúce kategórie (nie pridá k nim) — `replaceCategories` flag

## End-to-end testy (Playwright)

- `finance-tracker/e2e/*.spec.ts`, konfigurácia `playwright.config.ts` (desktop 1280×850, `sk-SK`, Europe/Bratislava; Vite dev server spustí sama). Spúšťa ich CI job `e2e` v `.github/workflows/ci.yml` (Postgres, `db:setup`, `db:seed-dev-user`, backend cez `tsx`), takže bránia aj deployu
- Lokálne: backend na :3001 nad lokálnou DB so seedom (nižšie), potom `cd finance-tracker && npm run test:e2e`. Bez `playwright install` sa dá použiť predinštalovaný Chromium cez `PW_CHROMIUM_PATH`
- Testy sa prihlasujú ako `dev@finvu.local` a nemajú závisieť od poradia ani od dát z predošlého behu: názvy cez `unique()`, sumy pri importe náhodné (duplikáty sa hľadajú podľa dátumu a sumy). Telefónny aj desktopový zoznam sú v DOM naraz, preto `locator('visible=true')`
- `npm test` (vitest) beží len nad `src/` (`--dir src`), e2e súbory nespúšťa

## Lokálne overovanie (demo účet neexistuje)

Demo účet bol zrušený (2026-11-01) a z kódu aj databázy odstránený. Lokálne sa overuje cez seed vývojového používateľa:

- **Seed**: `cd backend && npm run db:seed-dev-user` (`backend/src/scripts/seed-dev-user.ts`), idempotentný
- **Email**: `dev@finvu.local`, **heslo**: `DevPass123!` (len lokálna DB; údaje sa nedávajú do README)
- Bežný účet s overeným e-mailom (bez SMTP), bez domácnosti. Dáta: kategórie, 3 mesiace transakcií, fixný výdavok (Nájom) a opakujúci sa príjem (Výplata)
- Skript odmietne beh pri `NODE_ENV=production` aj pri `DATABASE_URL` mimo `localhost`/`127.0.0.1`

### Kód
- Vždy TypeScript — žiadny `any`, žiadne implicitné typy
- Komponenty: funkcionálne + hooks, žiadne class components
- **Štýlovanie (ako to v appke naozaj funguje)**: dominuje inline `style={{…}}` s CSS premennými (v `src/` je ~2000 `style={` v 69 súboroch; Tailwind triedy sú vzácne, väčšinou len layout utility ako `flex`, `grid`, `hidden lg:flex`). Globálne štýly sú v `src/index.css` (Tailwind import, `--aurora-*` tokeny pre dark aj light, ~110 pomenovaných tried, napr. `.dense-card`, `.btn-primary`, `.input`)
  - **Farby, pozadia, okraje a tiene vždy cez tokeny** (`var(--aurora-glass)`, `--aurora-gline`, `--aurora-hi/lo/faint`, `--aurora-hover`, `--aurora-card-shadow`, akcenty `--aurora-violet/emerald/rose/amber/cyan`) — nikdy hardcoded hex/rgba, inak sa rozbije light mode
  - **Menej rámikov (V2, 2026-12-09, inšpirácia Revolut)**: karty (`GlassCard`, `.dense-card`, `HeroCard`) sú plocha bez obrysu (`1px solid transparent`, veľkosť sa nemení). Prvok so sklenenou výplňou v inej ploche nemá obrys. V hero sú čísla len popis + hodnota (`.hero-card` v `index.css` ruší výplň a rám sklenených dlaždíc). Deliace čiary medzi riadkami (`borderTop` s `--aurora-gline`) ostávajú. Obrys len pri výbere, zaostrení alebo stave (nad limitom). Filtračné čipy cez `chipColors()` (`utils/chip.ts`): aktívny `--aurora-hi` s textom `--aurora-bg`, neaktívny len výplň
  - **Okná a vysúvacie panely (M1, 2026-12-09)**: v tmavej téme tmavomodré `--aurora-panel` #0B1828; staré `--bg`/`--bg2`/`--bg3`/`--bg4` tiež v modrej (boli fialovo-čierne). BottomSheet má obrys `--aurora-gline`, žiadnu fialovú žiaru
  - **Najprv použi zdieľaný komponent**: `GlassCard` (sklenená karta), `HeroCard`, `CategoryDonutCard`, `DenseList` (`.dense-card`), `BottomSheet`/`CompactModal`, `ConfirmDialog`. Nový vzhľad karty nepíš odznova, rozšír tieto
  - **Pomenovaná trieda v `index.css`** patrí tam, kde inline štýl nevie: `:hover`/`@media (hover: hover)`, media queries (`.dt-only`, `.mb-only`), pseudo-elementy, animácie, štýly opakované v mnohých súboroch
  - **Inline štýl** je v poriadku pre hodnoty závislé od props/stavu/dát (farba kategórie, šírka progress baru, `transform`), pre jednorazové rozmery a pre `style` override na zdieľanom komponente (`<GlassCard style={{ padding: 20 }}>`)
  - **Tailwind utility triedy** na jednoduchý layout a responzivitu (`flex`, `grid`, `gap-*`, `hidden lg:flex`); nemiešať Tailwind a inline štýl pre tú istú vlastnosť
- Mobile-first — každý komponent najprv pre mobil
- Všetky UI texty cez i18n — žiadne hardcoded strings v SK ani EN

### API a dáta
- Všetky API volania cez `src/api/client.ts` — nikdy priamy fetch/axios mimo klienta. Jediná výnimka je hlásenie chýb (`src/lib/errorReporting.ts`): ide cez `fetch` s `keepalive`, aby fungovalo aj keď je rozbitý klient alebo sa stránka zatvára
- **Hlásenie chýb z klienta**: `installErrorReporting()` v `main.tsx` + `onUncaughtError` pri `createRoot` posielajú pád (správa, `súbor:riadok:stĺpec`, stránka, build) na `POST /api/client-errors` (`backend/src/routes/clientErrors.ts`, bez prihlásenia, rate limit 20 / 10 min, nič sa neukladá). Backend z toho spraví jeden riadok `[client-error] …` v logu kontajnera cez `redactText`. Sieťové chyby sa nehlásia, rovnaká správa len raz, najviac 5 za načítanie; v dev režime sa neposiela nič. Logy: `docker logs finance-tracker-repo-backend-1 | grep client-error`
- **Dátumy**: nikdy `toISOString().slice(0, 10)` na „dnes“ (je to UTC, o polnoci dá zlý deň). Frontend používa `todayISO()` / `toLocalISO()` z `src/utils/format.ts`, backend `localDateISO()` z `backend/src/lib/localDate.ts`
- **Zoznamy transakcií**: nikdy jedna požiadavka s `limit: 200` (server vráti max. 200 riadkov). Používa sa `getAllTransactions` (`src/api/allTransactions.ts`), ktorá stránkuje
- Token nikdy do localStorage — iba pamäť (access) + httpOnly cookie (refresh)
- `household_enabled` sa ukladá do DB (`users.household_enabled`) — nie len localStorage
- Stav domácnosti sa číta z `user.household_enabled` (AuthContext) — nie localStorage
- Avatar (fotka) sa ukladá ako súbor na disku (`uploads/avatars/<userId>.<ext>`, Docker volume `uploads_data`); DB (`users.avatar_url`) drží len cestu `/uploads/avatars/…?v=<ts>`. Emoji avatar sa ukladá priamo ako string, prázdny string avatar zmaže. Frontend rieši URL cez `utils/avatar.ts` (`isPhotoUrl`, `avatarSrc`)
- Theme preference: ukladá sa do DB aj localStorage cache

### Deploy
- Server: pedani.eu (Hetzner CX23); nasadenie robí GitHub Actions (pozri sekciu Deployment vyššie), nie ručný `deploy.sh`
- `.npmrc` má `legacy-peer-deps=true` kvôli vite-plugin-pwa@1.2/vite@8 konfliktu
- Do gitu pridávaj **len konkrétne upravené súbory explicitne** (`git add cesta/k/súboru …`), nikdy `git add -A` ani `git commit -a` — priečinok `rev/` v koreni repozitára je cudzí a untracked. Potom `git commit` a push na `origin` aj `gitea`
- git remotes: `origin` = GitHub (triggers Actions), `gitea` = self-hosted Gitea
- VŽDY pushuj na oba: `git push origin main && git push gitea main`
- Ak je `gitea` nedostupná, uveď to v zhrnutí a remote nemeň (ani URL, ani token)
- GitHub Actions automaticky nasadí na pedani.eu pri každom push na origin/main

### Štýl práce
- Surgical changes — meniť len čo je potrebné, nič navyše
- Pred implementáciou: krátky plán čo sa zmení a prečo
- Po každej zmene: overiť že `npm run build` prebehne bez chýb
- Pri nejasnostiach: opýtať sa, nie hádať

### Čo netreba vysvetľovať každú session
- Projekt je PWA rodinný finance tracker, backend na api.pedani.eu
- Frontend volá REST API cez axios klienta, nie Dexie
- Auth: WebAuthn + Google OAuth + PIN + JWT/httpOnly cookies
- Žiadny TweaksPanel — bol odstránený
- Notifikácie (NotificationCenter.tsx): jeden server-computed feed `GET /api/notifications/feed?today=YYYY-MM-DD` (kind + params, texty sa prekladajú na klientovi vo `feedItemToNotification`); read stav sa persistuje do `localStorage` kľúča `finvu_read_notifications`
- Topbar má `NotificationCenter` ako self-contained komponent (vlastný state, vlastné API volania)

## Serverové poznámky (pedani.eu)
- NIKDY nespúšťať build/deploy príkazy ako root (sudo) — spôsobuje permission problémy
- Ak nastane EACCES/permission denied: `sudo chown -R deploy:deploy /var/www/finance-tracker-repo /var/www/finance-tracker`
- .env súbor pre frontend: `/var/www/finance-tracker-repo/finance-tracker/.env` s `VITE_API_URL=https://api.pedani.eu`
- Backend .env: `/var/www/finance-tracker-api/.env`

## Backend infraštruktúra

### Plánované úlohy (`backend/src/jobs/`)
- `midMonthReport.ts` — súhrn v polovici mesiaca (15. o 8:00); zapína ho stĺpec `users.weekly_email_enabled` (historický názov, v DB ostáva)
- `monthlyReport.ts` — súhrn na konci mesiaca
- `cleanup.ts` — nočné upratovanie (3:30)

### Docker
- Backend beží ako Docker container: `finance-tracker-repo-backend-1`
- PostgreSQL beží ako separátny Docker container: `finance-tracker-postgres-1`
- Príkazy (BEZ pomlčky — nová syntax):
```bash
docker compose restart backend
docker compose logs backend --tail=50
docker compose up --build -d
```
- **NIKDY nepoužívať `docker-compose` (s pomlčkou)** — na tomto serveri nie je k dispozícii

### PostgreSQL — definícia a upgrade
- Postgres **NIE je** v repo `docker-compose.yml` (ten definuje len backend) — je v samostatnom `/var/www/finance-tracker/docker-compose.yml`, image `postgres:17-alpine`, dáta v named volume `finance-tracker_postgres_data` (external)
- **Dve DB identity** (rôzne roly!):
  - Backend kontajner: rola `user`, host `postgres` (container link) — v `backend/.env`
  - CI deploy migrácia: rola `finance_user` (vlastník schémy), host `localhost:5432` — v GitHub secrete `DATABASE_URL`
- **`pg_hba.conf`**: `127.0.0.1`/`::1`/`local` = `trust` (bez hesla); všetko ostatné vrátane docker bridge subnetu = `scram-sha-256` → docker-published spojenia **vyžadujú heslo**
- **Major version upgrade gotcha** (16→17): `pg_dump` jednej databázy **nezachová cluster roly ani heslá** (sú globálne). Po fresh init + restore treba `finance_user` znovu vytvoriť s LOGIN + heslom zhodným s GitHub secretom `DATABASE_URL`, inak CI deploy zlyhá na `password authentication failed for user "finance_user"` (kód `28P01`). Postup: čistý volume → `docker compose up -d postgres` → restore z `pg_dump` ako rola `user` → `ALTER ROLE finance_user WITH LOGIN PASSWORD '...'` + `ALTER ROLE "user" PASSWORD '...'` (decoded z `backend/.env` DATABASE_URL)
- **`gh secret set`**: hodnotu posielať cez **stdin** (`printf '...' | gh secret set DATABASE_URL --repo ...`) — **NIE** `--body -` (nastaví doslovný reťazec, prejaví sa ako `getaddrinfo ENOTFOUND base`)

### Nginx
- Konfigurácia v repozitári: `nginx/api.pedani.eu.conf` (a `nginx/finvu.pedani.eu.conf`). Živý súbor `/etc/nginx/sites-enabled/api.pedani.eu.conf` je **symlink** na `/etc/nginx/sites-available/api.pedani.eu.conf`
- **Pravidlo: najprv diff, potom nasadiť.** Živý súbor nikdy neprepisuj naslepo, môže obsahovať ručné opravy, ktoré v repe nie sú. Postup: diff repo vs. živý súbor, záloha živého súboru s časovou pečiatkou mimo `sites-enabled`, skopírovať, `sudo nginx -t`, až potom `sudo systemctl reload nginx` (reload, nie restart). Pri zlyhaní `nginx -t` vrátiť zálohu
- `api.pedani.eu` má **rate limit 30 r/s s burstom 100 na IP** (`limit_req_zone api_per_ip`, `limit_req ... burst=100 nodelay` v `location /`); nad limit prichádza **429**. Hromadné akcie vo frontende preto musia posielať požiadavky po dávkach (pozri `src/lib/deleteAllTransactions.ts`)
- **Security hlavičky (HSTS, X-XSS-Protection a pod.) posiela helmet** z `backend/src/index.ts`; nginx ich nemá duplikovať. Nginx pridáva `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy` a `Permissions-Policy`
- `client_max_body_size 20M` — potrebné pre avatar upload (base64 ~5MB)

### Rate limiting (`backend/src/routes/auth.ts`, `backend/src/lib/authLimiters.ts`)
Limity na IP (express-rate-limit), všetky odpovedajú rovnakým telom `AUTH_RATE_LIMITED`:
- `registerLimiter` (aj `resend-verification`): 5 req / 15 min
- `loginLimiter` (`admin-login`, `google`): 20 req / 15 min, počíta všetky požiadavky
- `passwordLoginLimiter` (`login`): 20 req / 15 min; `pinLoginLimiter` (`pin-login`): 8 req / 10 min; `webauthnVerifyLimiter`: 20 req / 10 min — to sú `signInLimiter`, ktoré počítajú **len zlyhané pokusy** (`skipSuccessfulRequests`)
- `generalLimiter` (verify-email, forgot/reset-password): 20 req / 15 min
- `sensitiveLimiter` (zmena hesla/PIN, zmazanie účtu, deaktivácia, reauth): 10 req / 15 min
- `webauthnOptionsLimiter`: 20 req / 10 min; `pinDeviceStatusLimiter`: 30 req / 10 min
- `methodsLimiter`, `sessionCheckLimiter`, `pingLimiter`: 60 req / 15 min
- `refreshLimiter`: 200 req / 15 min — **MUSÍ byť vysoký**, inak F5 spôsobuje logout
- `refreshLimiter` **NESMIE** používať custom `keyGenerator` s `req.ip` priamo (IPv6 bug)

Zámok prihlasovania (`lib/loginLockout.ts`, `lib/lockoutStore.ts`, politika v `lib/lockoutPolicy.ts`) je samostatný a beží nad limitmi: 5 pokusov v okne 15 min zamkne kľúč na 15 min, uložené v Postgrese (`login_lockouts`).
- Pokus sa **rezervuje pred porovnaním hesla** (`reserveAttempt`, jeden atomický upsert pred vyhľadaním používateľa a bcrypt), takže paralelné požiadavky nemôžu prejsť kontrolou naraz; zamknutý kľúč dostane 429 aj so správnym heslom
- Kľúče: heslo = `passwordKey` (hash e-mailu, funguje aj pre neexistujúci účet), PIN = `pinKey` (userId), **admin = `adminKey` viazaný na IP** (nie jeden globálny zámok)

### Avatar upload
- Max veľkosť: 10MB binárne (kontrolované v `auth.controller.ts` — `avatarUrl.length > 14_000_000` base64 znakov)
- Formát: base64 data URL poslaný ako JSON `{ avatarUrl: string }` — server ho dekóduje a uloží na disk (`lib/avatarStorage.ts`), do DB ide len verejná cesta
- Statické servovanie: `GET /uploads/…` (express.static, immutable cache, `?v=` cache-buster); helmet má `crossOriginResourcePolicy: cross-origin` aby frontend origin mohol obrázky embednúť
- Express JSON limit: 1mb globálne, 15mb len pre `/api/auth/avatar`; Nginx limit: 20M
- Migrácia starých base64 avatarov z DB: `docker exec finance-tracker-repo-backend-1 node dist/scripts/migrate-avatars.js`

---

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

### Farby a pozadie
- **Pozadie (BG B2, 2026-12-10)**: `--aurora-bg-image` = jemné zrno (SVG `feTurbulence`, dlaždica 160 px, zahladí schodíky prechodu na OLED) + svetlo zhora v strede + zvislý prechod (tmavá: #071F3B → #00070F, svetlá: #EEF5FD → #D3E4F5). Statické, žiadny pohyb
- Pozadie stránky a farby všeobecne: tokeny `--aurora-bg` / `--aurora-bg-image` a ostatné `--aurora-*` z `src/index.css` (dark aj light), nie hardcoded hex

### Dashboard — sekcie
Pevné detaily jednotlivých sekcií sa tu nevedú (zastarávali) — zdroj pravdy je `src/pages/Dashboard.tsx`. Stručne: hero karta (`HeroCard`; tretie číslo je „Zmena v decembri“ = príjmy − výdavky mesiaca, D2 2026-12-09; posledný riadok odhadu sa volá „Koniec decembra (odhad)“, tvary mesiacov `t.dashboard.monthsIn` / `monthsEndOf`), karta denného rozpočtu, heatmapa výdavkov (`ExpenseHeatmap`) a donut graf (`CategoryDonutCard`), rozpočet na desktope pod heatmapou a grafom na celú šírku ľavého stĺpca (`BudgetAttentionCard wide`: limity vľavo, „Podľa plánu“ vpravo; D1 2026-12-09), pravý panel (karty bez spoločného rámu, 320 px): nadchádzajúce platby → odhad konca mesiaca (`ForecastCard`: riadky výpočtu príjmy − fixné = ostáva na bežné míňanie − variabilné doteraz − variabilné do konca odhadom → výsledok, + zostatok účtu na konci) → sporenie ak `savings_enabled`. Mobil: platby, odhad, rozpočet, sporenie pod hero. Farba „o X dní“ jedným pravidlom `utils/countdown.ts` (červená po termíne a dnes, oranžová zajtra, inak neutrálna). Mobil: jeden stĺpec; desktop (lg+): dva stĺpce.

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
- Aktivita: celý zvolený mesiac podľa dátumu platby (nie času zápisu), jeden stĺpec, ďalších 50 položiek sa načíta pri posune (`GET /api/households/:id/activity?limit&offset`, max 50); čas zápisu („pred 3 h“) len pri položkách zapísaných dnes. Čipy Všetci · člen filtrujú len zoznam, súčty nie. Desktop má vpravo lepkavú kartu mesiaca s výdavkami každého člena

### Uzávierka mesiaca
- `pages/MonthClose.tsx` + `hooks/useMonthClose.ts` (vlastné čísla): na desktope dva stĺpce (výsledok + nad limitom | bez kategórie + porovnanie s mesiacom predtým)
- Prehľad 1.–7. dňa: pás pod hero (`components/MonthCloseStrip.tsx`) „Uzavri november · +29,10 € · 1 kategória nad limitom“; otvorenie alebo ✕ ho skryje do ďalšieho mesiaca (`localStorage` `finvu_month_close_seen`)

## Known patterns & conventions
- **Zvolený mesiac platí len na stránke, kde bol vybraný** (`monthPick` v `App.tsx`): po prechode na inú stránku aj späť je vždy aktuálny mesiac (majiteľ 2026-12-09). Výnimka: Uzávierka → „Otvoriť mesiac“ otvorí uzavretý mesiac na Prehľade (`onMonthChange(m, y, 'dashboard')`)
- **Pozdrav na Prehľade**: ráno / popoludnie / večer; od 18:00 do rána „Dobrý večer“ („Dobrú noc“ je rozlúčka, kľúč `greetingNight` zrušený). Čiarka pred menom je správne (oslovenie)
- **Klávesové skratky** (zoznam aj v palete Ctrl K): ← zbalí a → rozbalí bočný panel (App.tsx), N nový výdavok, P nový príjem, / Hľadať (Topbar). Mimo textových polí a otvorených dialógov. Mesiac sa šípkami neprepína (majiteľ chce šípky na panel)
- **BottomSheet swipe-to-close**: drag handle + header area are touch targets. Swipe down >80px closes with 250ms slide-out animation. `translateY` state + `isDragging` ref control the gesture. `touchAction: 'none'` on panel prevents scroll conflict.
- **BottomSheet `onImportCsv` prop**: optional prop — when provided, shows a 36×36px `FileUp` icon button in the header (right of title, left of close). Only pass when NOT in edit mode. On click: close sheet first, open CSV modal after 150ms timeout.
- **Import CSV button — desktop**: outlined style — `height: 40px`, `padding: 0 20px`, `borderRadius: 12px`, `border: 1.5px solid var(--violet)`, `background: transparent`, hover `rgba(124,58,237,0.08)`. Same height as primary Pridať button.
- **Import CSV button — mobile**: removed from header row entirely. Accessible via BottomSheet header icon when user taps the bottom-nav „+“.
- **Header row — mobile**: Income, VariableExpenses, FixedExpenses pages use `className="hidden lg:flex"` on the header row — completely hidden on mobile. The bottom-nav „+“ handles add, BottomSheet header handles Import CSV.
- **dashView default**: initializes from `localStorage || 'family'`. Force-reset to `'personal'` only fires after `!isLoading && user && !householdEnabled` — never before user data is loaded. Complementary effect sets `'family'` when household becomes enabled and no saved preference exists.
- **Pie chart interaction**: outer `pieChartCard` div has `onClick={() => { setClickedIndex(null); setLegendHoverIndex(null) }}`. Pie wrapper stops propagation. Three states: `activeIndex` (pie hover), `legendHoverIndex` (legend hover), `clickedIndex` (locked click). Effective display index = `clickedIndex ?? legendHoverIndex ?? activeIndex`. Legend items highlight on hover AND click. Segment expands for all three states via `activeShape={renderPieShape}`.
- **Settings useEffect**: NEVER call `html.setAttribute('data-theme', ...)` in Settings mount useEffect. Theme is managed by App.tsx IIFE on load and Topbar/Login `toggleTheme`. Settings only applies accent color and compact mode on mount.
- **Theme toggle buttons in Settings**: column layout (icon 18px above label 11px), `minWidth: 56px`, `padding: 8px 12px`, `borderRadius: 12px`, violet border+bg when active, `var(--bg3)` when inactive.
- **MutationObserver for theme reactivity**: ExpenseHeatmap, Settings theme state, and Topbar theme state all use `MutationObserver` on `document.documentElement` watching `data-theme` attribute to stay in sync when theme changes from another component.
- **Login/Register light mode**: background uses `var(--bg)` not hardcoded `#0a0814`. Input styles use theme-aware colors via `inputStyle(focused, theme)` function. Google button background/color also theme-aware.

## Modules
- **BottomSheet** (`components/BottomSheet.tsx`): props: `open`, `onClose`, `title`, `children`, `footer?`, `onImportCsv?`. Mobile: slides up from bottom with drag-to-close. Desktop: centered modal. Drag handle + header are swipe targets on mobile.

## PIN lock — gotchas

- `loginWithPin` v `AuthContext` musí volať `sessionStorage.setItem('pin_verified_session', 'true')` — inak `PinLock` sa ukáže druhýkrát po PIN prihlásení
- Po logout musí `usePinLock` resetovať `locked = true` — inak ďalší login cez heslo/Google nevyvolá PinLock
- `pin_verified_session` kľúč (sessionStorage) + `lock_method` (localStorage) sú dve rôzne veci — nemiešať

## Key constraints
- `BottomSheet` `onImportCsv` must be `undefined` when in edit mode — import only makes sense when adding new records
- Never render both mobile and desktop Import CSV buttons simultaneously — use `hidden lg:flex` / `lg:hidden` pattern
- `dashView` force-reset to `'personal'` requires `user` to be loaded — add `&& user` guard to prevent premature reset on initial render
- **Chyby z API**: backend vracia `{ error: <anglický text>, code }` cez `apiError("CODE")` (`backend/src/lib/apiErrors.ts`, prihlasovacie v `authErrors.ts`); nikdy nie slovenský text v `error`. Frontend zobrazuje `apiErrorMessage(err, fallback, t)` (`src/utils/apiError.ts`) — preklad z i18n skupiny `apiErrors`, nikdy nie text zo servera. Nový kód = pridať do `apiErrors.ts` aj do `apiErrors` vo všetkých 5 jazykoch (test to kontroluje)
- **i18n — nový jazykový kľúč**: pridať do **všetkých 5 súborov** (`finance-tracker/src/i18n/{sk,en,cs,pl,hu}.ts`) naraz; v angličtine (`en.ts`) sa apostrofy escapujú (`'You\'re'`); TypeScript build zlyhá ak chýba kľúč v niektorom súbore
- **LanguageSwitcher dropdown**: používa `position: fixed` + `getBoundingClientRect()` — **nie** `position: absolute`, pretože `SectionCard` má `overflow: hidden` ktoré by dropdown orizlo
- **Savings deep link**: `App.tsx → getPageFromHash()` stripuje `?` query params — bez toho by `#sporenie?id=X` padlo na dashboard
- **Migrácie pri deployi**: CI (`deploy.yml`) spúšťa `npm run db:migrate` na serveri pred buildom kontajnera — ručne netreba nič. Kód musí fungovať aj nad novou schémou so starou verziou (migrácia beží skôr, než sa vymení kontajner), takže stĺpce/tabuľky odstraňovať až v ďalšom releasi
