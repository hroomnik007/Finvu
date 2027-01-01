# Finvu — backend infraštruktúra a server

Detail k `finance-tracker/CLAUDE.md`. Čítaj pri práci na backende, serveri, DB, nginx, rate limitoch alebo avatare.

## Migrácie v produkcii
**Spustenie migrácií v produkcii** (vnútri Docker kontajnera):
```bash
docker exec finance-tracker-repo-backend-1 node dist/scripts/migrate.js
```
- Migrácie musia byť **skopírované do produkčného Dockerfile stage** (COPY migrations) — inak nie sú dostupné v kontajneri
- Len GitHub remote (`origin`) je relevantný pre server-side git operácie — Gitea je LAN-only a server ho nedosiahne

## Serverové poznámky (pedani.eu)
- NIKDY nespúšťať build/deploy príkazy ako root (sudo) — spôsobuje permission problémy
- Ak nastane EACCES/permission denied: `sudo chown -R deploy:deploy /var/www/finance-tracker-repo /var/www/finance-tracker`
- .env súbor pre frontend: `/var/www/finance-tracker-repo/finance-tracker/.env` s `VITE_API_URL=https://api.pedani.eu`
- Backend .env: `/var/www/finance-tracker-api/.env`

## Backend infraštruktúra

### Plánované úlohy (`backend/src/jobs/`)
- `midMonthReport.ts` — súhrn v polovici mesiaca (výpočty `lib/midMonthSummary.ts`, vzhľad `lib/midMonthEmailHtml.ts`; 15. o 8:00); zapína ho stĺpec `users.weekly_email_enabled` (historický názov, v DB ostáva)
- `monthlyReport.ts` — súhrn na konci mesiaca (vzhľad `lib/monthlyEmailHtml.ts`, spoločné časti oboch e-mailov `lib/emailLayout.ts`: svetlé farby inline, tmavé cez `prefers-color-scheme`; texty `lib/monthlyEmailText.ts`)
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
  - CI deploy migrácia: rola `finance_user` (vlastník schémy), host `127.0.0.1:5432` — od 2027-01-01 ju `scripts/ci-gate.sh` číta z `backend/.env` na serveri, GitHub secret `DATABASE_URL` sa už nepoužíva
- **`pg_hba.conf`**: `127.0.0.1`/`::1`/`local` = `trust` (bez hesla); všetko ostatné vrátane docker bridge subnetu = `scram-sha-256` → docker-published spojenia **vyžadujú heslo**
- **Major version upgrade gotcha** (16→17): `pg_dump` jednej databázy **nezachová cluster roly ani heslá** (sú globálne). Po fresh init + restore treba `finance_user` znovu vytvoriť s LOGIN + heslom zhodným s `DATABASE_URL` v `backend/.env` na serveri, inak CI deploy zlyhá na `password authentication failed for user "finance_user"` (kód `28P01`). Postup: čistý volume → `docker compose up -d postgres` → restore z `pg_dump` ako rola `user` → `ALTER ROLE finance_user WITH LOGIN PASSWORD '...'` + `ALTER ROLE "user" PASSWORD '...'` (decoded z `backend/.env` DATABASE_URL)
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
- `suggestionsLimiter` (`/subscriptions/suggestions`): 60 req / 15 min na používateľa
- `summaryLimiter` (`lib/accountLimits.ts`; `/transactions/summary`, `balance-at-month`, `summary-cards`, `monthly-series`): 900 req / 15 min **na používateľa**, kód `RATE_LIMITED`
- `refreshLimiter` **NESMIE** používať custom `keyGenerator` s `req.ip` priamo (IPv6 bug)

Zámok prihlasovania (`lib/loginLockout.ts`, `lib/lockoutStore.ts`, politika v `lib/lockoutPolicy.ts`) je samostatný a beží nad limitmi: 5 pokusov v okne 15 min zamkne kľúč na 15 min, uložené v Postgrese (`login_lockouts`).
- Pokus sa **rezervuje pred porovnaním hesla** (`reserveAttempt`, jeden atomický upsert pred vyhľadaním používateľa a bcrypt), takže paralelné požiadavky nemôžu prejsť kontrolou naraz; zamknutý kľúč dostane 429 aj so správnym heslom
- Kľúče: heslo = `passwordKey` (hash e-mailu, funguje aj pre neexistujúci účet), PIN = `pinKey` (userId; počíta sa sem aj aktuálny PIN pri zmene a zrušení PIN-u), **admin = `adminKey` viazaný na IP** (nie jeden globálny zámok)

Stropy na účet (`lib/accountLimits.ts`): 2 000 opakovaných riadkov, 10 000 vkladov, 200 000 transakcií (pri zápise, importe aj obnove zálohy); počíta sa to, čo v účte už je, plus nové. Prekročenie = 400 `ACCOUNT_LIMIT_REACHED`, obnova sa celá vráti. Začiatok sledovania najskôr 2000-01-01 (starší dátum sa posunie). Dôvod: zostatok prechádza každý opakovaný riadok za každý mesiac a backend je jeden proces. Domácnosť má najviac 10 členov (`MAX_HOUSEHOLD_MEMBERS`, 409 `HOUSEHOLD_FULL`), návrhy predplatného čítajú najnovších 2 000 výdavkov. Rodinné súčty sa počítajú na riadok, nie riadok × mesiac (`cumulativeBalanceFromRows`, `rowsByMonth`).

Vydanie relácie (`issueTokens`) zamkne riadok používateľa a overí, že heslo / PIN, s ktorým sa prihlásenie porovnalo, je stále uložené; inak vráti `null`. Reset a zmena hesla aj deaktivácia preto menia `users` a mažú `refresh_tokens` **v jednej transakcii**. Refresh token má náhodné `jti`. Neoverená adresa odpovie na prihlásenie rovnako ako nesprávne heslo (401 `INVALID_CREDENTIALS`) a rovnako sa počíta do zámku; appka preto ponúka nový overovací odkaz po každom neúspechu.

E-maily, ktoré vie vyvolať ktokoľvek zadaním adresy (`lib/mailCooldown.ts`, v pamäti): obnova hesla najviac raz za 2 min na adresu, overenie / „účet už existuje“ tiež raz za 2 min (spoločne). Odpoveď API je rovnaká, či mail odišiel alebo nie. Denný strop zámerne nie je (cudzí človek by ním zablokoval obnovu). Staršie odkazy na obnovu platia do svojho vypršania; po použití jedného sa zmažú všetky.

### Avatar upload
- Max veľkosť: 10MB binárne (kontrolované v `auth.controller.ts` — `avatarUrl.length > 14_000_000` base64 znakov)
- Formát: base64 data URL poslaný ako JSON `{ avatarUrl: string }` — server ho dekóduje a uloží na disk (`lib/avatarStorage.ts`), do DB ide len verejná cesta
- Statické servovanie: `GET /uploads/…` (express.static, immutable cache, `?v=` cache-buster); helmet má `crossOriginResourcePolicy: cross-origin` aby frontend origin mohol obrázky embednúť
- Express JSON limit: 1mb globálne, 15mb len pre `/api/auth/avatar`; Nginx limit: 20M
- Migrácia starých base64 avatarov z DB: `docker exec finance-tracker-repo-backend-1 node dist/scripts/migrate-avatars.js`
