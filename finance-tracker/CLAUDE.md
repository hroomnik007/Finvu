# Finvu 2026 v3 — CLAUDE.md

Tento súbor je jadro (pravidlá, príkazy, index). Detaily sú v `../docs/claude/` — **prečítaj len ten súbor, ktorý sa týka úlohy**, nie všetky.

## Index — keď pracuješ na X, najprv si prečítaj Y
| Oblasť | Súbor |
|---|---|
| Sporenie, Kategórie, opakované položky a zostatok, predplatné, štítky, Profil, Onboarding, logo, auth flows, i18n detail, PIN lock | `docs/claude/modules.md` |
| Layout, hero karty, hlavné menu, topbar, dashboard, zoznamy, Ročný, CSV import, Domácnosť, Uzávierka, štýlovanie detail, UI patterns | `docs/claude/ui.md` |
| Server pedani.eu, migrácie v produkcii, cron joby, Docker, PostgreSQL (roly, upgrade), nginx, rate limiting + lockout, avatar upload | `docs/claude/backend-infra.md` |
| Playwright e2e, lokálny seed používateľ (`dev@finvu.local`) | `docs/claude/testing.md` |

Pri zmene správania v niektorej oblasti aktualizuj príslušný súbor v `docs/claude/`, nie tento.

## O projekte
PWA na sledovanie rodinných financií, mobile-first, privacy-first. Hosting `pedani.eu` (Hetzner CX23), backend `https://api.pedani.eu`, dev API `http://localhost:3001` (`VITE_API_URL`).
- React 19 + TypeScript 6 (frontend) / 7 (backend) + Vite 8, Tailwind CSS 4, Recharts, Vite PWA + Workbox, jsPDF + xlsx + papaparse; presné verzie v `package.json`
- Auth: Google OAuth, PIN, heslo, JWT access token len v pamäti + refresh v httpOnly cookie (token refresh queue v `src/api/client.ts`); WebAuthn predvolene vypnuté (`PASSKEYS_ENABLED`, routes vracajú 410)
- i18n: SK (primárny) / CS / PL / HU / EN
- Vizuál: Aurora design system, tokeny `--aurora-*` v `src/index.css`. Fonty self-hosted (`src/fonts.css`) — nepridávať Google Fonts, CSP ich nepovoľuje
- Notifikácie: jeden server feed `GET /api/notifications/feed?today=YYYY-MM-DD`, texty prekladá klient (`feedItemToNotification`), read stav v `localStorage` `finvu_read_notifications`. Žiadny TweaksPanel, žiadne Dexie

Štruktúra `finance-tracker/src/`: `api/` (axios klient + modul na oblasť), `components/`, `pages/`, `hooks/`, `context/`, `i18n/`, `types/`, `utils/`. Aktuálny stav zisti cez `ls`.

## Príkazy
```bash
cd finance-tracker
npm run dev       # http://localhost:5173 (API → localhost:3001)
npm run build
npm test          # vitest len nad src/
npm run test:e2e  # pozri docs/claude/testing.md
```

## Kód
- Vždy TypeScript — žiadny `any`, žiadne implicitné typy; funkcionálne komponenty + hooks
- Mobile-first; všetky UI texty cez i18n, žiadne hardcoded stringy
- **Farby, pozadia, okraje a tiene vždy cez `--aurora-*` tokeny**, nikdy hardcoded hex/rgba (rozbije light mode)
- Najprv použi zdieľaný komponent (`GlassCard`, `HeroCard`, `CategoryDonutCard`, `DenseList`, `BottomSheet`/`CompactModal`, `ConfirmDialog`). Štýly: inline `style` s tokenmi dominuje, pomenované triedy v `index.css` pre hover/media/animácie, Tailwind len layout. Detail v `docs/claude/ui.md`
- **i18n — nový kľúč** do všetkých 5 súborov `src/i18n/{sk,en,cs,pl,hu}.ts` naraz (štruktúra = `typeof sk`, build inak zlyhá); v `en.ts` escapovať apostrofy

## API a dáta
- Všetky API volania cez `src/api/client.ts`. Jediná výnimka: hlásenie chýb `src/lib/errorReporting.ts` (`fetch` + `keepalive` na `POST /api/client-errors`; logy `docker logs finance-tracker-repo-backend-1 | grep client-error`)
- **Chyby z API**: backend vracia `{ error: <anglický text>, code }` cez `apiError("CODE")` (`backend/src/lib/apiErrors.ts`, auth v `authErrors.ts`). Frontend zobrazuje `apiErrorMessage(err, fallback, t)` (`src/utils/apiError.ts`), nikdy text zo servera. Nový kód = `apiErrors.ts` + `apiErrors` vo všetkých 5 jazykoch (test kontroluje)
- **Dátumy**: nikdy `toISOString().slice(0, 10)` pre „dnes“ (UTC). Frontend `todayISO()` / `toLocalISO()` (`src/utils/format.ts`), backend `localDateISO()` / `appToday()` (`backend/src/lib/localDate.ts`, Europe/Bratislava)
- **Zoznamy transakcií** cez `getAllTransactions` (`src/api/allTransactions.ts`, stránkuje; server vráti max. 200)
- Hromadné akcie posielať po dávkach (nginx limit 30 r/s, burst 100 → 429; vzor `src/lib/deleteAllTransactions.ts`)
- Token nikdy do localStorage. `household_enabled`, téma a jazyk sa ukladajú do DB (`users.*`); stav domácnosti čítať z `user.household_enabled` (AuthContext)
- Avatar fotka = súbor na disku, DB drží len cestu; URL cez `utils/avatar.ts`

## Databázové migrácie
Číslované SQL v `backend/migrations/` (posledné číslo over cez `ls`), nová = ďalšie číslo, **len tam**. `backend/drizzle/` je zmrazená pôvodná schéma — nič do nej nepridávať. CI overuje schému voči `backend/src/db/schema.ts` (`npm run db:check-schema`) a pri deployi spúšťa `npm run db:migrate` pred výmenou kontajnera → kód musí fungovať nad novou schémou aj v starej verzii; stĺpce/tabuľky odstraňovať až v ďalšom releasi.

## Deploy a git
- **Produkciu nasadzuje výlučne GitHub Actions** (`.github/workflows/deploy.yml`, `DEPLOYMENT.md`) po pushi na `origin/main`: `lint` (ESLint, typecheck, testy, npm audit, schéma) → `deploy-frontend` / `deploy-backend` podľa zmenených ciest. `deploy.sh` ani iné skripty sa proti produkcii **nespúšťajú bez výslovného pokynu majiteľa**. nginx konfigurácia sa cez CI nenasadzuje
- `git add` **len konkrétne súbory**, nikdy `git add -A` / `git commit -a` (`rev/` v koreni je cudzí, untracked)
- Push vždy na oba remotes: `git push origin main && git push gitea main`. Ak je `gitea` nedostupná, uveď to v zhrnutí a remote nemeň (ani URL, ani token)
- `.npmrc` má `legacy-peer-deps=true` (vite-plugin-pwa vs. vite 8)
- Na serveri nikdy build/deploy ako root (sudo); detaily v `docs/claude/backend-infra.md`

## Štýl práce
- Surgical changes — meniť len čo je potrebné
- Pred implementáciou krátky plán, pri nejasnostiach sa opýtať
- Po zmene overiť `npm run build`

## Key constraints
- `CompactModal` `onImportCsv` musí byť `undefined` v edit mode; nikdy nerenderovať mobilné aj desktopové Import CSV tlačidlo naraz (`hidden lg:flex` / `lg:hidden`)
- `dashView` force-reset na `'personal'` až po načítaní `user` (`&& user` guard)
- `LanguageSwitcher` dropdown: `position: fixed` + `getBoundingClientRect()` (nie `absolute`, `SectionCard` má `overflow: hidden`)
- `App.tsx → getPageFromHash()` stripuje `?` params — inak `#sporenie?id=X` padne na dashboard
- `refreshLimiter` musí ostať vysoký (200 / 15 min), inak F5 odhlasuje
