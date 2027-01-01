# Finvu — moduly a doménové pravidlá

Detail k `finance-tracker/CLAUDE.md`. Čítaj pri práci na danom module.

## Auth flows (implementované)
- login / register / logout / refreshToken / getMe
- verifyEmail / forgotPassword / resetPassword
  - `POST /api/auth/verify-email { token, password }` overí e-mail a rovno prihlási. Samotné otvorenie odkazu neoverí nič: heslo z registrácie dokazuje, že účet nezaložil na cudziu adresu niekto iný. Nesprávne heslá počíta zámok hesla (`passwordKey`). Kto heslo nepozná, nastaví si nové cez obnovu (tá účet tiež overí)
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

## Modul Sporenie

- **API endpointy**: `GET/POST /api/savings`, `PATCH /api/savings/:id`, `DELETE /api/savings/:id`
- **Pozastaviť/Obnoviť**: `PATCH /api/savings/:id/pause` a `/resume` — nastavujú `paused` boolean v DB
  - **Finvu nerobí automatické prevody ani pripomienky** (S1/S2 2026-12-09): „Treba mesačne“ = zostáva ÷ mesiace do termínu (`goalMonthly`), len informácia; po termíne sa nepočíta, cieľ dostane štítok „Termín uplynul …“. Žiadne texty typu „automaticky“, „Mesačný prevod“, „Pripomienka“
  - UI: štítok „Pozastavené“ v riadku cieľa aj v detaile; tlačidlo prepína medzi `Pozastaviť`/`Obnoviť`
- **Archív (migrácia 046 `archived_at`)**: `PATCH /:id/archive` a `/unarchive`, len vlastník. Archivovaný cieľ zmizne zo zoznamu, súčtov, Prehľadu, Domácnosti, notifikácií aj mesačného e-mailu; vklady a zostatok sa nemenia. Zoznam je zbalený dole v Sporení, odtiaľ sa dá cieľ vrátiť. `useSavings` vracia `goals` (živé) a `archivedGoals`
- **Splnený cieľ** má v detaile „Archivovať cieľ“ a „Zvýšiť cieľovú sumu“ (otvorí úpravu v tom poli); Upraviť/Zmazať sú pod „…“, Vložiť a Plán tam nie sú
- **Stránka (S1 A)**: hero (odložené „z X“, Odporúčaný vklad v mesiaci, Zostáva, lišta pod celým riadkom), karta „Ciele“ s riadkami (ikona, názov, stav, lišta, „X z Y · chýba Z“, vpravo „Treba mesačne“ len pri budúcom termíne) a tlačidlom Nový cieľ; desktop vpravo 300 px (`.savings-layout`): „Odporúčaný vklad v decembri“ (súčet cieľov s budúcim termínom, nie pozastavených ani splnených) a „Posledné vklady“ zo všetkých cieľov
- **Detail (S2 A)**: suma „z X“ + lišta + „% · zostáva“, modré Vložiť, textové Upraviť / Pozastaviť / Zmazať, „Plán“ (Cieľová suma, Termín, Treba mesačne), „Vklady“. Mobil: panel zdola (spoločný `.dlg`)
- **Deep link**: otvorenie detailu cieľa zapíše `#sporenie?id=GOAL_ID` do URL
  - F5 / zdieľanie URL: `useEffect` v `SavingsPage` pri načítaní goals skontroluje hash parameter `?id=` a auto-otvorí detail
  - `App.tsx → getPageFromHash()` stripuje query params (`split('?')[0]`), takže `#sporenie?id=X` zostane na savings stránke
- **Hook**: `useSavings` — exportuje `{ goals, archivedGoals, addGoal, updateGoal, deleteGoal, pauseGoal, resumeGoal, archiveGoal, reload }`
- **Spoločný cieľ (N4, migrácia 042 `savings_goal_members`)**: vlastník pozve člena **svojej domácnosti** (`POST /api/savings/:id/members`), pozvaný dostane notifikáciu (`savingsInvite`, prvá vo feede; klik otvorí Sporenie s kartou pozvania `GoalInvites`). Prijať (`POST /:id/accept`) mu zapne `savings_enabled`; Odmietnuť (`/decline`) pozvanie zmaže. `GET /api/savings` vracia vlastné aj prijaté ciele s `role` (owner/member) a pri zdieľaných `owner`, `members`, `contributions`
  - Člen vidí cieľ a vkladá; upraviť, pozastaviť a zmazať smie len vlastník (403). Každý maže len svoje vklady. Rodinný mesačný e-mail ukazuje len vlastné a prijaté ciele. Vklad znižuje zostatok toho, kto ho vložil (`savings_deposits.user_id`). Opustiť / zrušiť pozvanie = `DELETE /:id/members/:userId`; vklady v cieli ostanú
  - Odchod z domácnosti alebo odobratie z nej ukončí zdieľanie cieľov v oboch smeroch vrátane čakajúcich pozvaní (`lib/sharedGoals.ts`, migrácia 045); prijať pozvanie ide len v spoločnej domácnosti s vlastníkom cieľa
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

- **Limit spoločnej kategórie je rodinný všade** (2026-12-22): Prehľad, Variabilné, Fixné, Kategórie, Domácnosť aj formulár výdavku rátajú výdavky všetkých členov (`hooks/useSharedBudgets.ts`), pod pásom je podiel členov (`SplitBar`, `MemberSplit`). Rovnako upozornenie vo zvončeku (`othersInShared` v `notifications.controller.ts`); jeho zavretie platí len do konca mesiaca (mesiac je v id `budget-<kategória>-YYYY-MM`), pri fixnej platbe len pre daný termín (`fixed-<transakcia>-YYYY-MM`). Vlastné kategórie ostávajú len tvoje
- **Farba človeka** je všade rovnaká (`usePersonColors`, `utils/personColor.ts`): avatar, Domácnosť, rozdelenie limitov
- Kategória partnera sa zobrazuje tvojou ikonou a farbou, ak máš rovnomennú (`utils/ownCategory.ts`)

## Prevod v domácnosti (migrácia 044)

- `transactions.is_transfer`: peniaze medzi členmi domácnosti. Každý si svoju stranu zapíše (alebo označí) sám. **Mení len zostatok** toho, kto ju má; neráta sa do príjmov, výdavkov, rozpočtov, grafov, mesačných e-mailov, úspechov ani návrhov predplatného
- Prevod nemá kategóriu ani štítok (server ich vynuluje), nemôže byť opakovaný (`400`), hromadná zmena kategórie ho preskočí. Záloha ho prenáša (`isTransfer`)
- Nový súčet nad `transactions` musí mať `is_transfer = false`, okrem zostatku. Kontroluje `backend/src/test/transfer.int.test.ts`
- UI: `components/Transfer.tsx`, `hooks/useTransfers.ts`; prepínač vo formulári vidí len ten, kto má v domácnosti ďalšieho člena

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
- Bezpečnosť a Dáta sú len odkazy do Nastavení (`settings_open_section`), nie kópie. Jazyk, formát dátumu a predvolená stránka sú v Nastavenia → Všeobecné (ukladá sa hneď; server prijíma aj `savings`)
- **Krajina**: SK, CZ, HU, PL, GB; stĺpec `users.country` (migrácia 041, null = ešte nevybraná, appka ukáže SK), ukladá sa hneď cez `PATCH /api/auth/settings` `{ country }` (iná hodnota sa ignoruje). Predtým sa neukladala vôbec
- **Telefón**: pole bolo odstránené z UI aj save logiky
- **Jazyk**: zmena jazyka v Settings ukladá preferenciu do DB (`users.language`)

## Onboarding

- **Celý onboarding je checklist „Prvé kroky“** na dashboarde (`components/FirstRunChecklist.tsx`, logika v `utils/firstRun.ts`). Žiadna blokujúca obrazovka, tutoriál ani bannery (zrušené 2026-11)
- Povinné kroky: príjem, výdavok, limit (odškrtávajú sa samé z dát). Nepovinné: šablóna rozpočtu (len kým je ponuka otvorená), dátum začiatku sledovania (otvorí okno v Dashboarde; bez neho platí deň registrácie), PIN (Nastavenia → Bezpečnosť cez `settings_open_section`), domácnosť
- Modré tlačidlo má len najbližší nesplnený povinný krok, nepovinné sú zbalené pod „Nepovinné kroky“
- Checklist sa skryje po splnení povinných krokov alebo zatvorení; vtedy sa zapíše `user.onboarding_complete` (DB) a ponuka šablóny zmizne
- **Budget template**: výber šablóny **nahradí** existujúce kategórie (nie pridá k nim) — `replaceCategories` flag

## PIN lock — gotchas

- **6 číslic**: nový PIN má 6 číslic (`backend/src/lib/pinFormat.ts`, `src/utils/pin.ts`). Starší 4-miestny platí, kým ho majiteľ nevymení: po odomknutí sa otvorí `PinSetupModal` s `required`. Počet číslic drží `users.pin_length` (NULL = 4) a klient ho berie z `user.pin_length`, na prihlásení z `pin-device-status`; nikde ho nepísať natvrdo
- **Jeden PIN pre všetky zariadenia**: PIN patrí účtu (`users.pin_hash`). Na ďalšom zariadení ho netreba nastavovať: `pinLogin` prijme prehliadač s cookie `pinDevice` alebo s platnou reláciou (`hasLiveSession`) a po správnom PIN-e mu cookie vydá. Bez oboch sa PIN odmietne ešte pred porovnaním. Samotné prihlásenie heslom zariadenie zámerne neviaže (cudzí počítač)
- `loginWithPin` v `AuthContext` musí volať `sessionStorage.setItem('pin_verified_session', 'true')` — inak `PinLock` sa ukáže druhýkrát po PIN prihlásení
- **Odhlásenie bez pripojenia** (`lib/pendingLogout.ts`, kľúč `finvu_logout_pending`): príznak sa nastaví pred požiadavkou a zruší ho až odpoveď servera alebo nové prihlásenie. Kým platí, `refreshAccessToken` reláciu neobnoví, štart appky neotvorí uložené dáta a prihlásenie ukáže oznam; odosiela sa znova pri `online` a každých 30 s
- **Viac kariet** (`lib/sessionSync.ts`, `BroadcastChannel`): odhlásenie alebo prihlásenie iného účtu v jednej karte obnoví ostatné. Ak obnova tokenu vráti iný účet, karta sa načíta znova a čakajúce požiadavky neodošle
- Po logout musí `usePinLock` resetovať `locked = true` — inak ďalší login cez heslo/Google nevyvolá PinLock
- `pin_verified_session` kľúč (sessionStorage) + `lock_method` (localStorage) sú dve rôzne veci — nemiešať
