# Finvu — testy a lokálne overovanie

Detail k `finance-tracker/CLAUDE.md`.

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
