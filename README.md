# Ecological Profile of the Gomel Region

A web platform that brings together open environmental data on the Gomel Region (Belarus) and gives residents a public channel for reporting environmental problems.

Developed for the national competition *«100 ideas for Belarus»*.

---

## Abstract

Environmental information about the Gomel Region is scattered. It sits in agency reports, PDF bulletins and separate websites, is updated rarely and is seldom tied to a map. Residents have no simple way to report an illegal dump, a discharge into a river or smoke from a chimney, or to follow what happens to such a report.

This project addresses both gaps with a single public profile of the region built on continuously updated data:

1. **Ambient air quality.** Hourly values of PM2.5, PM10, NO₂, SO₂, O₃, CO and the US AQI are collected for all 21 district centres. The source is the CAMS atmospheric composition model, accessed through the Open-Meteo API, together with a 5-day forecast.
2. **Surface water.** Daily river levels come from 21 gauging stations of the Belarusian hydrometeorological service (Belhydromet), compared against each station's own thresholds. Water-quality exceedances are taken from Belhydromet's quarterly reviews.
3. **Industrial emissions.** Emissions from stationary sources come from the open data of the National Statistical Committee (Belstat).
4. **Citizen reports.** A resident can submit a geolocated report with photos in about thirty seconds, with or without an account. Each report goes through moderation and then a public status lifecycle.

Two methodological principles run through the design. First, *every figure carries its source and date*, and modelled values are labelled as such. Second, *no regional averages are shown*: instead of a single "mean AQI" for the region, the interface shows the selected town against the spread across all towns, and counts the days on which WHO guideline values were exceeded. A regional average would hide exactly the places and days that matter.

---

## Contents

1. [Problem statement and objectives](#1-problem-statement-and-objectives)
2. [Functionality](#2-functionality)
3. [System architecture](#3-system-architecture)
4. [Data sources and methodology](#4-data-sources-and-methodology)
5. [Data model](#5-data-model)
6. [Technology stack](#6-technology-stack)
7. [Repository structure](#7-repository-structure)
8. [Getting started (local development)](#8-getting-started-local-development)
9. [Testing](#9-testing)
10. [Production deployment](#10-production-deployment)
11. [Performance](#11-performance)
12. [Limitations and future work](#12-limitations-and-future-work)
13. [Licensing and attribution](#13-licensing-and-attribution)

---

## 1. Problem statement and objectives

| Audience | Need |
|---|---|
| Residents | What is the air like today; report a dump or a discharge; follow the report |
| Authorities and environmental services | Reports by district, response times |
| Industry | Regional emission trends and public accountability |
| Schools, universities, activists | Educational material and open data |

The objectives are:

- **O1.** A single map-centred profile of the region on live data, with no hand-entered or invented figures.
- **O2.** Automated, scheduled collection of air quality and river levels, so that the profile stays current without manual work.
- **O3.** A low-friction reporting channel with moderation, public statuses and real-time updates.
- **O4.** Usable on a phone in the field and on a weak laptop over a slow connection. The home page must stay usable on Slow 4G (see [§11](#11-performance)).

## 2. Functionality

The site interface is available in Russian and Belarusian. Switch languages in the navigation menu or footer. The preference is saved in the browser. Articles, news, report descriptions and text from external sources retain their original language.

**Home page (regional profile)**

- **Interactive map** (MapLibre GL). It shows the oblast with district boundaries, rivers and neighbouring regions from local GeoJSON layers, so it also works offline. On zoom it adds vector detail from OpenFreeMap. Every town is coloured by its current AQI. The map also shows citizen reports in real time, gauging stations with their level trend, and river sections with water-quality exceedances. An intro animation flies the camera from all of Belarus to the oblast.
- **Air section**, with five views:
  - *By town*: days above the WHO guideline for each pollutant, plus a daily chart of the selected town against the min–max spread of all towns;
  - *Table*: all towns at once;
  - *Forecast*: hourly AQI for ~5 days and the best three-hour window for a walk;
  - *Hourly profile*: the average diurnal cycle of a pollutant;
  - *AQI calendar*: each day's highest hourly US AQI for the selected town, with missing days marked separately.
- **Water section**:
  - cards for all gauging stations, worst first, each with a 30-day level chart and threshold zones;
  - a dialog per station;
  - quarterly water-quality reviews presented as books on a shelf.
- **Industry section**: regional emissions of stationary sources, the share retained by treatment facilities, a ranking of regions and the national composition by pollutant.

**Other pages**

- **District comparison** (`/compare`): a choropleth and a ranking of the 22 territories by one indicator, plus a side-by-side comparison of two districts. A composite index is deliberately absent, because the indicators have different units and any weights would be arbitrary.
- **News and knowledge base** (`/news`, `/kb`): editable through the admin UI. River-situation reviews are imported from Belhydromet automatically.
- **Data and methodology** (`/data`): every source used, with publisher, licence and access date.

**Citizen reports**

- The public list at `/reports` can be filtered by district and category. The URL preserves the selected filters.

- Reports are submitted at `/reports/new`. Each report has a point on the map, a category, an optional description and up to 5 photos. A form draft survives page reloads.
- An account is optional. An anonymous author receives a personal link containing a browser-generated key. Guests are rate-limited to 10 reports per 10 minutes per IP.
- The status lifecycle is: `new → accepted → forwarded → resolved`, with `rejected` possible at any step. Each transition is written to an audit trail.
- Changes appear for every visitor without a reload, through PocketBase realtime subscriptions.
- **Automatic pre-check.** A profanity filter rejects reports with obscene words; it is resistant to common obfuscations. A plausibility score with explicit reasons is shown to moderators as a hint, not as a decision.
- **Moderation queue** (`/moderation`). Photos of unmoderated reports are blurred until a moderator opens them.
- **Results showcase** (`/results`): resolved reports and the median time to resolution.

**Cross-cutting features**

- Light, dark and system themes.
- A service worker: repeat visits load code from disk, and without network the site opens with the last loaded data.

## 3. System architecture

```
                 ┌──────────────────────────── Server ────────────────────────────┐
                 │                                                                 │
 Browser ─HTTPS─▶│  Caddy  ── static frontend (precompressed .br / .gz)           │
                 │    │                                                            │
                 │    └──▶ PocketBase  /api/*  REST + realtime (SSE)               │
                 │              │      /_/     admin UI                            │
                 │              │                                                  │
                 │              ├─ pb_data/      SQLite, uploaded photos, backups   │
                 │              ├─ pb_migrations/ schema as code                    │
                 │              └─ pb_hooks/     JS hooks: cron jobs, API rules     │
                 │                               enforcement, custom routes         │
                 └─────────────────────────────────────────────────────────────────┘
                                │                 │                  │
                                ▼                 ▼                  ▼
                     Open-Meteo Air Quality   pogoda.by (river   belgidromet.by
                     (hourly)                 levels, 2×/day)    (reviews, 2×/day)
```

- **Backend.** A single PocketBase binary provides the SQLite storage, authentication, REST and realtime API, file storage, the admin UI and backups. Business rules that cannot be trusted to the client live in API rules and in JavaScript hooks (`back/pb_hooks`). These rules cover status transitions, which fields each role may change, district assignment by point-in-polygon, rate limits and the auto-check.
- **Frontend.** A single-page application served from the same origin as the API, so no CORS is needed. All data access goes through TanStack Query hooks in `front/src/api/`. Components contain no data.
- **First-screen loading.** `index.html` paints a static shell and immediately requests `GET /api/eco/home`, a single aggregated response for the first screen, while the JavaScript bundle is still downloading.

### Scheduled jobs

All schedules are in UTC.

| Job | Schedule | Purpose |
|---|---|---|
| `air_fetch` | `5 * * * *` | Hourly Open-Meteo request for all active points: recent values plus a 5-day forecast. Backfills automatically after downtime. |
| `air_daily` | `20 21 * * *` | Daily aggregates for the previous Minsk days. Keeps hourly data for the current year and at least the past 90 completed days. |
| `river_fetch` | `40 6,14 * * *` | Gauging stations in the oblast and their levels for the last 30 days. |
| `hydro_news` | `15 9,15 * * *` | Imports new Belhydromet river-situation reviews as news items. |
| `catch_up` | once after start | PocketBase does not re-run missed jobs, so this job catches up air, rivers and news after the server was down. |

### Custom API routes

| Route | Description |
|---|---|
| `GET /api/eco/home` | First-screen data in one response. It returns the same records and fields as the corresponding collection queries. |
| `GET /api/eco/reports/{id}?key=…` | A report opened through an anonymous author's personal link. A wrong key returns 404. |
| `GET /api/eco/health` | Returns 503 when air data is older than 3 h or river levels older than 48 h. |
| `GET /api/eco/sources/status` | Public freshness timestamps and thresholds for the seven feeds shown on `/status`. |
| `GET /api/eco/firms/history?from=2020-01-01&to=2025-12-31` | Inclusive Minsk dates. Returns counts by district and month, a 0.05° grid, up to 300 recent points, coverage and the last known observation across all dates. Use `summary=1` or `district=<id>` for just total, coverage and last. |
| `GET /api/eco/firms` | Public seven-day VIIRS snapshot. Returns UTC `fetchedAt` and `sites` with observation time, coordinates, district ID, satellite, confidence and radiative power in MW. Returns 503 before the first successful import. |

## 4. Data sources and methodology

| Domain | Source | Acquisition | Notes |
|---|---|---|---|
| Air quality (fact and forecast) | Open-Meteo Air Quality API, CAMS model | hourly cron | **Model data**, not station measurements: grid ~10–40 km, computed for the town centre. CC BY 4.0. |
| River levels | Belhydromet, pogoda.by | cron, twice a day | Daily level at 08:00 local time, in cm above each station's gauge datum. |
| River-situation reviews | Belhydromet, belgidromet.by | cron, twice a day | Official text, imported as is, with a link to the original. |
| Surface-water quality | Belhydromet quarterly reviews, Dnieper and Pripyat basins | manual extraction each quarter → `back/seed/water/` | Only exceedances and extremes are published; Q1–Q3 2026 are included. |
| Industrial emissions | Belstat open data (dataportal.belstat.gov.by); Belstat booklets *Environmental Protection in the Republic of Belarus* (2025, 2026) | CSV exports → `back/seed/belstat/` | Available by region only; no district- or enterprise-level data is published. |
| District and oblast boundaries | OpenStreetMap via Nominatim | build scripts in `back/seed/tools/` | ODbL. |
| District centre coordinates | GeoNames | build script | CC BY 4.0. |
| Rivers, neighbouring borders | Natural Earth 1:10m | build scripts | Public domain. |
| Basemap detail on zoom | OpenFreeMap (OpenMapTiles, OSM data) | vector tiles at runtime | Not loaded at the overview zoom level. |

**Methodological decisions**

- **Air quality is judged against WHO guidelines.** The site uses the 2021 WHO 24-hour guideline values: PM2.5 15 µg/m³, PM10 45 µg/m³, NO₂ 25 µg/m³, SO₂ 40 µg/m³. Air quality is reported as *the number of days on which the daily mean exceeded the guideline*, together with the worst day.
- **Daily means use local days.** Daily means are computed over local Minsk days. A day is stored only if at least 18 of its 24 hourly values are present.
- **The AQI is shown separately.** It follows the US EPA breakpoints and appears as a distinct scale. It is based on the worst hour, so a "moderate" AQI can coexist with a day that is within WHO guidelines. The interface explains this.
- **No regional averages.** Every view shows the selected town or district against the spread across all towns.
- **River levels are only comparable within one station.** Each gauging station has its own datum, so a level is assessed only against that station's thresholds: low (navigation), floodplain and dangerous. Levels from different rivers are never compared with each other.
- **Water quality as a ratio to the norm.** Exceedance is expressed as *how many times worse than the norm* a value is. For "maximum" norms that is value / norm; for "minimum" norms, such as dissolved oxygen, it is norm / value.
- **Emissions from stationary sources.** These are computed as *generated − captured*, which is Belstat's method. For the Gomel Region this gives 108.2 kt (2023), 95.1 kt (2024) and 79.9 kt (2025), which matches published figures.
- **Citizen reports are assigned to districts by point-in-polygon.** Points outside the oblast are rejected.

## 5. Data model

The schema is defined in PocketBase and versioned as migrations in `back/pb_migrations/`. TypeScript types for the frontend are generated with `pocketbase-typegen`.

| Group | Collections |
|---|---|
| Reference | `districts` (21 districts + Gomel city, with OSM polygons), `sources` (every dataset with publisher, licence and date) |
| Air | `air_points` (21 points), `air_readings` (hourly; unique on point + timestamp), `air_daily` (daily aggregates) |
| Water | `river_posts` (gauging stations with thresholds), `river_levels` (daily; unique on station + date), `water_readings` (quarterly exceedances) |
| Industry | `emission_stats` (Belstat, by territory, year, indicator and pollutant), `enterprises`, `places` |
| Reports | `reports`, `report_events` (status history, written only by hooks) |
| Content | `news`, `articles` (knowledge base) |
| Accounts | `users`, with a `role` of `user`, `moderator` or `admin` |

**Access control.** Reference, air, water and emission collections are publicly readable and admin-writable. Reports are publicly visible only once moderated: an author sees their own reports, and moderators see all of them. Field-level permissions and valid status transitions are enforced in `back/pb_hooks/reports.pb.js`.

## 6. Technology stack

| Layer | Technology |
|---|---|
| Backend | **PocketBase 0.42.3**: SQLite, auth, REST, realtime over SSE, file storage, admin UI; JavaScript hooks run on the embedded goja engine |
| Frontend | **React 19**, **TypeScript** (strict), **Vite 8** |
| Routing and data | React Router 8, TanStack Query 5, PocketBase JS SDK |
| UI | Tailwind CSS 4, shadcn/ui on Radix primitives, Lucide icons, Motion |
| Maps | MapLibre GL 6 with react-map-gl; own GeoJSON layers; OpenFreeMap vector tiles |
| Charts | Custom SVG charts; vendored [bklit](https://ui.bklit.com) components (d3) for river levels |
| Content safety | DOMPurify for rich text from the admin editor |
| Quality | Vitest, oxlint, Prettier |
| Serving | Caddy 2: TLS, precompressed static files, API compression |

## 7. Repository structure

```
.
├── Caddyfile                 # production web server config
├── back/
│   ├── pb_hooks/             # cron jobs, hooks, custom routes, CLI commands (*.pb.js, lib/)
│   ├── pb_migrations/        # schema migrations (applied automatically on `serve`)
│   ├── seed/                 # reference data: districts, air points, sources, emissions, water, articles
│   │   ├── belstat/          # Belstat CSV exports
│   │   ├── water/            # manual extracts of quarterly water reviews
│   │   └── tools/            # scripts that rebuild seed files and map layers
│   └── tests/                # API rules and hooks tests against a running PocketBase
└── front/
    ├── index.html            # static shell and first-screen data request
    ├── sw/sw.js              # service worker (code cache and offline mode)
    ├── public/geo/           # static map layers (oblast, rivers, borders)
    └── src/
        ├── api/              # PocketBase client, generated types, query hooks per domain
        ├── components/       # map, sections, charts, reports, UI primitives
        ├── content/          # all user-facing texts (Russian)
        ├── lib/              # pure logic: statistics, geometry, formatting (unit-tested)
        ├── pages/            # route pages
        └── styles/tokens.css # design tokens (light and dark)
```

## 8. Getting started (local development)

### 8.1 Prerequisites

- **Node.js** 20.19+ or 22.12+ (required by Vite 8) and npm.
- **PocketBase 0.42.3.** Download the archive for your OS from the [PocketBase docs page](https://pocketbase.io/docs/) and put the binary into `back/`. New releases are no longer published on GitHub (the last one there is 0.40.6); the docs page links to the author's download site, which also has `checksums.txt`. PocketBase looks for `pb_hooks/`, `pb_migrations/` and `pb_data/` next to the binary. The hooks and tests are checked against 0.42.3, so use this version.

On Windows the binary is `pocketbase.exe`. Replace `./pocketbase` with `.\pocketbase.exe` in the commands below.

### 8.2 Backend: first run

Run from `back/`:

```bash
./pocketbase migrate up                                   # create the schema
./pocketbase superuser upsert admin@example.com 'change-me-please'
./pocketbase seed                                         # reference data from back/seed (idempotent)
./pocketbase air-backfill                                 # model history for the current year and at least the past 90 days
./pocketbase wind-fetch                                   # modelled wind at 10 m for the map after seed
./pocketbase firms-archive                                # optional one-time backfill after migrations and seed
./pocketbase firms-fetch                                  # NASA FIRMS thermal anomalies after seed
./pocketbase radiation-fetch                              # latest gamma dose rates from Belhydromet after seed
./pocketbase river-fetch                                  # gauging stations and 30 days of levels (after seed)
./pocketbase hydro-news                                   # latest Belhydromet river reviews
./pocketbase serve --http 127.0.0.1:8090
```

- The custom commands do not apply migrations themselves, so `migrate up` comes first.
- Run `air-backfill` once on installations with only 90 days of air history. An explicit `YYYY-MM-DD` argument can backfill older daily aggregates too.
- `seed` can be re-run after any change in `back/seed/`.
- The admin UI is available at <http://127.0.0.1:8090/_/>. Scheduled jobs can be triggered manually under *Settings → Crons*.

To make a user a moderator, register them on the site first, then run:

```bash
./pocketbase set-role moderator@example.com moderator    # roles: user, moderator, admin
```

Password recovery uses the PocketBase `users` email flow. In the PocketBase admin UI, set **Settings → Application → Application URL** to `http://localhost:5173` locally or the site's public HTTPS URL in production. Configure SMTP under **Settings → Mail settings**. For local testing, use a local mail catcher. The default reset email links to `/reset-password` on the frontend after the backend loads the reset hook.

### 8.3 Frontend

Run from `front/`:

```bash
npm ci
npm run dev                # http://localhost:5173, proxies /api and /_/ to 127.0.0.1:8090
```

Other scripts:

| Command | Purpose |
|---|---|
| `npm run build` | Type-check and build into `front/dist` (with `.br` / `.gz` files and the service worker) |
| `npm run preview` | Serve the production build locally |
| `npm test` | Unit tests |
| `npm run lint` | oxlint |
| `npm run format` | Prettier |
| `npm run typegen` | Regenerate `src/api/pocketbase-types.ts` from the local `back/pb_data` after a schema change |

The service worker is installed only in production builds. `npm run preview` installs it on the preview port; to remove it, use DevTools → Application → Service workers → Unregister.

### 8.4 Telegram moderation bot

The notification bot in `bot/` runs on Python 3.11+ with aiogram. It subscribes to PocketBase Realtime, checks for missed report events after reconnecting and once a minute when idle, and posts the details and status actions to a private Telegram chat. Allowlisted Telegram users can change statuses through the dedicated PocketBase `moderator` account. See the [bot setup guide](bot/README.md).

### 8.5 Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `VITE_PB_URL` | frontend build | PocketBase URL when the frontend is not served from the API origin (default `/`) |
| `VITE_SITE_URL` | frontend build | Site address, e.g. `https://eco.example.by`, for the absolute `og:image` URL in link previews. Without it the URL stays relative and the build warns |
| `VITE_YANDEX_MAPS_API_KEY` | frontend build | Optional Yandex Maps JavaScript API 3.0 browser key for the report form. Set it in `front/.env.local` and restrict the key to the site and development hosts in Yandex's dashboard. The form uses MapLibre when no key is configured or the API fails to load. |
| `AIR_API_URL` | PocketBase | Overrides the Open-Meteo host (tests, proxy) |
| `RIVER_API_URL` | PocketBase | Overrides the pogoda.by host |
| `BELGIDROMET_URL` | PocketBase | Overrides the belgidromet.by host |
| `SITE_ADDRESS`, `PB_UPSTREAM`, `SITE_ROOT` | Caddy | Domain, PocketBase address, frontend build directory |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_MODERATOR_IDS`, `PB_MODERATOR_EMAIL`, `PB_MODERATOR_PASSWORD`, `PB_URL`, `SITE_URL` | Telegram bot | Bot API access, private moderation chat and authorized IDs, dedicated PocketBase moderator account and site links |

### 8.6 Rebuilding seed data and map layers

The scripts in `back/seed/tools/` rebuild the committed data files. They are needed only when sources change.

```bash
node back/seed/tools/build-districts.mjs     # district polygons (OSM) and centres (GeoNames)
node back/seed/tools/build-emissions.mjs     # Belstat CSV → emission_stats.json
node back/seed/tools/build-water.mjs         # quarterly water extracts → water_readings.json
node back/seed/tools/build-map-geo.mjs       # oblast outline and rivers → front/public/geo/
node back/seed/tools/build-map-borders.mjs   # neighbouring borders → front/public/geo/borders.geojson
```

Behind a proxy, prefix the network-bound scripts with `NODE_USE_ENV_PROXY=1`. After rebuilding, run `./pocketbase seed` again.

### 8.7 Open Data and API v1

`/open-data` provides a filtered preview, a reproducible API URL, source references and downloads. `/developers` shows live examples and snippets for Python, JavaScript and R. Restart PocketBase locally to load `pb_hooks/openData.pb.js` and `pb_hooks/lib/openData.js` after updating the backend, especially on Windows. The production deployment script installs both hooks and checks the catalog and a filtered air history query. No new database migration or API key is required.

| Public GET under `/api/v1/` | Parameters |
|---|---|
| `datasets` | JSON catalog with date coverage, filter values and field names |
| `cities` | Active air points, city codes and coordinates |
| `air/current` | `city`, `fields`. Latest non-forecast model hour per city. Check each UTC timestamp. |
| `air/history` | `city`, `interval=day\|hour`, `fields`, `from`, `to` in YYYY-MM-DD. Defaults to the latest 30 days or one hourly day. |
| `rivers/levels` | `post` (station code), `river`, `from`, `to` in YYYY-MM-DD. Default 30 days. |
| `water/quality` | `river`, `indicator`, `from`, `to` in YYYY-Q1 through YYYY-Q4. Selected quarterly findings only. |
| `emissions` | `territory`, `indicator`, `from`, `to` in YYYY. No individual facility data. |

Use comma-separated values for locations and indicators. Both date bounds are inclusive in Europe/Minsk. Air and river level queries accept at most 366 days. Results are limited to 10,000 rows. Split larger requests into disjoint periods. Invalid filters return 400, oversized results return 422 and empty selections return an empty array in `data`. Forecasts, missing readings, reports, user data and internal IDs are excluded. The catalog describes coverage bounds, not guaranteed completeness.

For example, `/api/v1/air/history?city=gomel,mozyr&fields=aqi_max,pm2_5_avg` returns JSON with `meta` and `data`. Add `&format=csv` for UTF-8 CSV with a BOM. Excel workbooks are generated in the browser with a separate metadata sheet. Cite the source, period, model status and retrieval date. A URL reproduces the selection, not an immutable snapshot. Retain the downloaded file for research. Check each publisher's redistribution terms before public release.

Run `node --test back/tests/openData.test.mjs` with a locally seeded PocketBase and populated air and river history. The read-only tests use `PB_URL` (default `http://127.0.0.1:8090`).

## 9. Testing

| Suite | Command | Requires |
|---|---|---|
| Frontend unit tests (statistics, geometry, formatting, routes) | `cd front && npm test` | — |
| Data hooks against a real backend | `cd front && PB_TEST_URL=http://127.0.0.1:8090 PB_SUPERUSER_EMAIL=… PB_SUPERUSER_PASSWORD=… npx vitest run src/api` | A running PocketBase after the first-run steps in [§8.2](#82-backend-first-run) |
| API rules and hooks, as anonymous / user / moderator / admin | `PB_URL=http://127.0.0.1:8090 PB_SUPERUSER_EMAIL=… PB_SUPERUSER_PASSWORD=… node --test back/tests/rules.test.mjs` | A running PocketBase with migrations, hooks and seed data |

The integration suites create their own records and delete them at the end. Without `PB_TEST_URL`, the frontend integration tests are skipped.

The schema enables PocketBase's default rate limits, including 2 sign-ins per 3 s per IP, and the suites sign in several users in a row. Locally, exclude `127.0.0.1` from rate limiting for the test run (`rateLimits.excludedIPs` in the settings, e.g. via `PATCH /api/settings` as a superuser) and clear it afterwards, and run the two suites one after the other, not in parallel.

## 10. Production deployment

The target is a small Linux VPS: 1 vCPU, 1–2 GB RAM, Ubuntu 24.04.

1. **Build the frontend:** `cd front && npm ci && VITE_SITE_URL=https://<domain> npm run build`.
2. **Copy to the server:**
   - `back/pb_hooks/`, `back/pb_migrations/` and `back/seed/`;
   - the PocketBase 0.42.3 binary for Linux, placed next to them;
   - `front/dist/`, which becomes `SITE_ROOT`.
3. **Run PocketBase as a service**, listening on localhost only. Migrations are applied automatically on `serve`. A minimal systemd unit:

   ```ini
   [Unit]
   Description=PocketBase (eco profile)
   After=network.target

   [Service]
   WorkingDirectory=/srv/eco/back
   ExecStart=/srv/eco/back/pocketbase serve --http 127.0.0.1:8090
   Restart=always

   [Install]
   WantedBy=multi-user.target
   ```

4. **Run the one-time data initialisation** from [§8.2](#82-backend-first-run): superuser, `seed`, `air-backfill`, `river-fetch`, `hydro-news`.
5. **Start Caddy** with the repository `Caddyfile`. Caddy obtains TLS certificates automatically and serves the precompressed static files with long-lived caching for hashed assets. It proxies `/api/*` and `/_/*` to PocketBase and compresses API responses on the fly, which PocketBase does not do itself.

   ```bash
   SITE_ADDRESS=eco.example.by PB_UPSTREAM=127.0.0.1:8090 SITE_ROOT=/srv/eco/site caddy run --config Caddyfile
   ```

6. **Trusted proxy and backups are set by a migration** (`1795039674_settings_proxy_backups.js`). PocketBase takes the client IP from `X-Forwarded-For`, which Caddy overwrites with the real one; without this, every guest would have Caddy's IP and the per-IP rate limits would apply to the whole site. Backups run daily at 02:30 Minsk and the last 7 are kept in `pb_data/backups`. **Copy them off the server** yourself, to S3-compatible storage (*Settings → Backups*) or another host.
7. **Set up an uptime monitor** on `https://<domain>/api/eco/health`, with an alert on any non-2xx response, in any external service that can notify Telegram or e-mail. The endpoint returns 503 when air data or river levels stop arriving.

Alternatively, the content of `front/dist` can be placed into `back/pb_public/` and served by PocketBase directly. The site works this way, but without brotli and without immutable caching of assets. In this mode PocketBase faces clients directly, so remove the `X-Forwarded-For` header under *Settings → Application → Trusted proxy*: otherwise a client can send the header itself and get around the rate limits.

### Releases on ecogomel.by

Run the commands below from the repository root. Both clients use Git, OpenSSH and the same server helper in `scripts/production.py`. Each machine needs its own authorized key at `~/.ssh/ecogomel` and the verified server key in `known_hosts`. Never commit private keys.

- On Linux use Python 3.12+ with venv and Node.js 24 with npm for builds. The client in `scripts/release.py` also supports a user-local Node distribution in `~/.local/share/ecogomel/node24/bin`. Status and rollback work without Node.
- On Windows use PowerShell, tar, Python and Node/npm. Connection settings live in `scripts/production.ps1`.

| Linux | PowerShell | Effect |
|---|---|---|
| `./status.sh` | `.\status.ps1` | Read the live revision and rollback target. Check the public HTML, JavaScript and API, systemd services, Umami heartbeat, PostgreSQL and free disk. |
| `./deploy.sh --what-if` | `.\deploy.ps1 -WhatIf` | Compare the production revision with pushed HEAD and print the components that would change. |
| `./deploy.sh --dry-run` | `.\deploy.ps1 -DryRun` | Read the production configuration and package committed HEAD locally. With Python 3.12+ installed, check the archive structure and digest. No upload or service changes. |
| `./deploy.sh` | `.\deploy.ps1` | Deploy changed components from the pushed, tracked branch. A release with no runtime changes is a no-op. |
| `./deploy.sh --apply-migrations` | `.\deploy.ps1 -ApplyMigrations` | Explicitly authorize reviewed new PocketBase migrations after an offline database backup. |
| `./rollback.sh --what-if` | `.\rollback.ps1 -WhatIf` | Preview the exact two revisions without changing the server. |
| `./rollback.sh` | `.\rollback.ps1` | Confirm a switch to the previous code for all components changed in the last release. After success the displaced version becomes the next rollback target. |

Linux rollback requires interactive confirmation unless you pass `--yes`. If the release included migrations, review schema compatibility and pass `./rollback.sh --keep-schema` even with `--yes`. The two preview modes always leave production unchanged.

The deployment uses a temporary Git archive under `build/`. Runtime paths must be clean. The scripts never commit or push, and exclude `tmp/`, test fixtures, local env files, database files and Telegram state. The production server needs Python 3.12 with venv, systemd and the existing services configured above.

| Git changes | Release behavior |
|---|---|
| `front/` | Run npm ci, tests and a production build with Umami settings. Publish only dist. |
| `back/pb_hooks/` | Check JavaScript syntax, replace hooks and restart ecopb. |
| `back/pb_migrations/` | Accept additions only. Stop ecopb, back up pb_data in `/root/eco-db-*`, and let PocketBase apply migrations on startup. |
| `back/seed/` | Update source files only. Seeding the live database is a separate manual operation. |
| `bot/eco_bot/`, `bot/requirements.txt` | Replace Python code or prepare a separate virtual environment from wheels. Restart ecobot and check for a stable process. |
| `Caddyfile` | Validate before switching, update both copies and reload Caddy. |

Review schema compatibility before deployment. An automatic recovery restores code only. Neither automatic recovery nor manual rollback rewinds user data or undoes a migration. After a migration the manual command requires `.\rollback.ps1 -KeepSchema`. Use it only when the old code works with the new schema. Keep a separate off-host backup.

On Ubuntu, the Python helper runs over SSH, checks the SHA-256 digest and expected revision under a lock, and swaps each component with Linux `renameat2`. Staging and live files must share a filesystem. A failed service or HTTP check triggers restoration in reverse order. The latest snapshot lives under `/root/eco-code-previous`. Legacy frontend backups remain usable before the first multi-component release. After an interrupted connection check `.\status.ps1` before retrying.

Run `python -B -m unittest discover -s scripts` with Python 3.12+ for isolated deployment and operations tests. Windows simulates the Linux directory exchange in the test only.

### Production monitoring and automatic deployment

The public [source status](https://ecogomel.by/status) reports publication times for continuously updated datasets. The fire feed uses its snapshot time, including weeks without detections. Freshness limits are operational thresholds in `back/pb_hooks/lib/sourceStatus.js`. The time of a successful import can differ from the date of the latest observation. Manually maintained sources and their publication periods are listed on `/data`.

Run `.\scripts\metrics.ps1 -Hours 24` from the deployment PC to inspect hourly history, last cron completions and alert state. The private SQLite history in `/var/lib/eco-watch` retains 90 days of minute samples. CPU is measured between ticks, RAM uses available memory, SSD measures used space on the PocketBase volume, and swap uses the allocated capacity.

The production SSH jail in `/etc/fail2ban/jail.d/eco-sshd.local` uses the systemd journal and `sshd[publickey=any]`. Five failures within 600 seconds block SSH from that IP for 600 seconds. Inspect with `fail2ban-client status sshd`. The two authorized keys belong to the desktop and laptop profiles. Key possession determines access, so keep each private key on its own device.

PocketBase caps serialized log details at 4096 bytes on startup, preserving smaller configured limits. Routine successful anonymous health checks and selected public data reads skip the activity log. Failed requests and job completion logs remain available. Production retains five days of logs. This is a per-entry limit, not a file size quota.

The default-branch poller queues CI results for the current head, commit IDs, deployment outcomes and verified rollbacks in `/var/lib/eco-deploy/events.db`. The separate `eco-release-alerts.timer` retries Telegram delivery every minute. It uses the report group and never passes bot credentials to the deploy process. Inspect with `journalctl -u eco-release-alerts -u eco-deploy`. Rapid pushes can supersede an earlier build between polls.

| Signal | Trigger |
| --- | --- |
| CPU / RAM / disk / swap | Five consecutive samples at 90 / 90 / 85 / 80 percent |
| Main or auxiliary database | Daily growth of 100 MiB, or 25% with at least 10 MiB growth. The first baseline takes 24 hours. |
| Combined SQLite WAL | More than 256 MiB |
| Scheduled hooks | Missing completion after 10 minutes of grace, 3 minutes for link expiry, or a partial import failure. Startup checks all seven catch-up steps. |
| Sources and API | Missing or late publication, or an unreachable local endpoint |
| Backups | No automatic archive or successful restore check within 27 hours |

Non-resource alerts require two consecutive failures. The report group gets one message on failure, a reminder every six hours and a recovery after two healthy samples. A failed log check leaves scheduled job alerts unchanged. The monitor retries transient systemctl and SQLite errors once and records diagnostics in `journalctl -u eco-watch`. A successful startup radiation import with regional readings covers the most recent hourly run only if it completed at or after that run was due. Notification failures retry on the next tick. A complete host or network outage requires a separate external uptime check.

`eco-reboot.service` uses the same Telegram group. A normal systemd reboot (including a manual `sudo reboot`) triggers a notice before networking stops. The next boot checks Caddy, PocketBase, the bot, the public site and API, and Umami. It allows up to 90 seconds for startup and reports any missing services. The interval includes startup checks. Forced resets can skip the first notice. Installation, service restarts and deployments stay silent. Check with `journalctl -u eco-reboot`.

At 03:10 Minsk time the restore service extracts the newest automatic archive into a private temporary directory, validates ZIP contents, both SQLite databases, foreign keys, reference data and linked attachments, then removes the temporary tree. It never replaces production data or starts restored hooks. All copies stay on the VPS. This does not protect against loss of the VPS.

GitHub Actions runs frontend, offline hook, bot, restore, monitoring and release tests on pushes and pull requests. Live integration suites remain separate per §9. Only successful default-branch builds can replace the disposable `codex/deploy-bundle` branch with a single archive of public runtime files. Keep this branch reserved. The Umami site ID is public frontend configuration. No server credentials are stored in Actions.

Every five minutes `eco-deploy.timer` checks the public GitHub API. The installed helper requires a successful workflow for the exact default-branch head, validates the bundle against the digest from the workflow job, selects changed runtime components and uses the existing locked deployment and rollback checks. Protect the default branch and workflow changes like production access. Schema changes, divergent histories and comparisons of 300 or more files require manual review. A rollback stays in place until a new commit. Stop `eco-deploy.timer` before manual maintenance and restart it afterwards.

For initial setup or a reviewed change to operations code, stage `scripts/` in a root-only temporary directory on the VPS and run `bash scripts/install-ops.sh` as root. The installer copies only the group ID and bot token into a root-only environment file. Repeat after bot token rotation. Review `systemctl list-timers 'eco-*'` and `journalctl -u eco-watch -u eco-restore -u eco-deploy`. The privileged helpers under `/opt/eco-ops` require explicit installation and are never replaced by the automatic deployment.

### Umami analytics (optional)

The site uses the [Umami HTTP collector](https://docs.umami.is/docs/api/sending-stats) and a PocketBase dashboard endpoint. Tested with self-hosted Umami 3.5.1 and PostgreSQL 17. Run the database and Umami in UTC. The dashboard groups the results in Europe/Minsk time.

1. Register a separate website in Umami for each environment. Use a dedicated account with access to that website and generate a [server API key](https://docs.umami.is/docs/api/authentication).
2. Set `UMAMI_URL` (server origin without `/api`, e.g. `http://127.0.0.1:3099`), `UMAMI_WEBSITE_ID` and `UMAMI_API_KEY` in the environment of the PocketBase service. Restart PocketBase with `back/pb_hooks/analytics.pb.js` in place. Keep the key out of Vite, source control and browser storage.
3. Before starting Vite or building the frontend, set `VITE_UMAMI_WEBSITE_ID` to the same public website ID and `VITE_UMAMI_ENDPOINT` to the browser-accessible collector URL (locally `http://127.0.0.1:3099/api/send`). On HTTPS use an HTTPS endpoint. When proxying, expose only the collector, keep the dashboard private and avoid forwarding site cookies or authorization headers. Collection is off if either frontend variable is missing.
4. Visit the public site as a guest. Open **Модерация → Аналитика сайта** (`/admin/analytics`) as a site user with role `admin`. PocketBase enforces this role on `GET /api/eco/analytics?days=1|7|30`. A PocketBase superuser session in `/_/` is separate. The dashboard refreshes once a minute while visible.

Only allowlisted public routes are counted. The tracker skips staff, Do Not Track, private links, query strings and fragments. It sends a referrer origin, viewport device information, browser language and event names. Umami receives the network request including its client IP and User-Agent. Town selections use public reference names. Section views require one second of activity. Report events count form starts and successful submissions independently, without report IDs, coordinates, text or files. Counts are estimates and begin when tracking is enabled. Keep test visits separate from production.

## 11. Performance

Measurements were taken on 16 Nov 2026 with a production build, compression as configured in the `Caddyfile`, Chrome network throttling and a cold cache.

| Network | First paint (shell) | Interface ready | Map ready |
|---|---|---|---|
| Fast 4G | 0.2 s | 1.0 s | 1.7 s |
| Slow 4G | 0.6 s | 3.1 s | 6.9 s |
| 3G | 2.1 s | 10.7 s | 24 s; an SVG preview of the oblast from 14 s |

On Slow 4G the original single-bundle build took 3.2 s to the interface and ~11 s to the map. About 240 KB are transferred before the interface is ready and about 860 KB before the map is ready (MapLibre with its worker accounts for 360 KB).

The main techniques were:

- a static HTML shell with stylesheets moved out of `<head>`;
- one aggregated first-screen request issued from `index.html`;
- parallel download of the map chunk and its worker;
- an SVG map preview on slow networks;
- lazy chunks for the sections below the map;
- precompressed brotli and gzip assets;
- a service worker for repeat visits.

The map intro animation was profiled separately on a throttled CPU. The flight frame time dropped from 39–56 ms to 16–18 ms, mostly by avoiding `step` expressions in MapLibre line gradients and by mounting HTML markers only after the flight.

## 12. Limitations and future work

- **Modelled air data.** CAMS values describe a ~10–40 km grid cell, not a measurement at a station. Integrating official monitoring data from Belhydromet depends on its availability in machine-readable form.
- **No enterprise- or district-level emissions.** These figures are not published, so the industry section stays at the regional level.
- **Manual quarterly extraction.** Water-quality data is extracted from Belhydromet's reviews by hand each quarter.
- **Photos are processed in the browser only.** Before upload the report form re-encodes each photo as JPEG of at most 2048 px, which also removes EXIF metadata, including location. A photo the browser cannot decode (HEIC outside Safari) is not attached; the form asks for JPEG or PNG instead, since moderators' browsers could not show it either. The server does not re-check uploads, because PocketBase hooks have no image library; a photo that still cannot be shown is replaced by the category icon.
- **Open items before production:**
  - the `Caddyfile` has been checked locally with Caddy 2.11.9 (compression, caching, SPA fallback, realtime, client IP), but not yet on a production host;
  - docker-compose is not part of the repository yet.
- **Planned:**
  - a Telegram bot for reports and AQI alerts;
  - a calendar heatmap of AQI;
  - a dashboard for authorities (response times by district);

### Satellite observations

Apply both fire migrations before running the importers. Run `./pocketbase firms-archive` manually when new [annual files for Belarus](https://firms.modaps.eosdis.nasa.gov/country/) appear. It processes one UTC year at a time from 2020 (VIIRS JPSS-1 / NOAA-20), verifies the inventory size and upserts observations by time, platform and coordinates. Run off peak. The scheduled job persists the rolling feeds for both satellites. Coverage records describe imported intervals, not guaranteed satellite visibility. Missing years and gaps longer than seven days may leave incomplete totals. Neither raw collection is public.

The Fires map reads the public European seven-day VIIRS CSVs for [NOAA-20](https://firms.modaps.eosdis.nasa.gov/data/active_fire/viirs-noaa20/csv/J1_VIIRS_C2_Europe_7d.csv) and [NOAA-21](https://firms.modaps.eosdis.nasa.gov/data/active_fire/viirs-noaa21/csv/J2_VIIRS_C2_Europe_7d.csv) through PocketBase. No MAP_KEY is required. After startup and at minutes 08 and 38 of each hour the importer filters pixel centers by district geometry. It replaces `pb_data/firms.json` only after both feeds pass validation. A Europe feed with no observations in the last 24 hours fails validation. The UI flags snapshots older than one hour. Rebuild a missing snapshot with `./pocketbase firms-fetch`.

Detections include industrial heat and repeated overpasses. Cloud cover can hide fires. The wind overlay shows current model data and cannot establish past smoke transport.

## 13. Licensing and attribution

No licence has been chosen for the project code yet.

Third-party data and code used by the project:

- Thermal anomalies: [NASA LANCE FIRMS](https://firms.modaps.eosdis.nasa.gov/active_fire/), VIIRS NOAA-20 and NOAA-21.

- Air quality: [Open-Meteo](https://open-meteo.com/), CAMS model data, CC BY 4.0.
- Map data: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, ODbL.
- Vector tiles: [OpenFreeMap](https://openfreemap.org/), © OpenMapTiles.
- Geographic names and coordinates: [GeoNames](https://www.geonames.org/), CC BY 4.0.
- Rivers and borders: [Natural Earth](https://www.naturalearthdata.com/), public domain.
- Wind at 10 m: [Open-Meteo Forecast API](https://open-meteo.com/en/docs), CC BY 4.0.
- Protected area outlines: [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, snapshot from 18 December 2026.
- Soil Cs-137: [Nilova et al., Radiation Hygiene 13(3), Table 2](https://doi.org/10.21514/1998-426X-2020-13-3-25-37), samples from 2017–2018. Settlement coordinates from [GeoNames](https://www.geonames.org/), CC BY 4.0.
- Gamma dose rates: [Belhydromet radiation monitoring](https://rad.org.by/monitoring/radiation.html). A direct link is required when using these materials.
- River levels and hydrological reviews: [Belhydromet](https://belgidromet.by/) ([pogoda.by](https://pogoda.by/)). The sources are cited on the site as their terms require.
- Emissions: [Belstat](https://www.belstat.gov.by/), open data portal and statistical publications.
- Chart components: vendored from [bklit](https://ui.bklit.com). Pattern components are derived from visx (MIT, see `front/src/components/charts/patterns/LICENSE-visx-pattern`).

The concept and section structure originate from the static prototype [kvaykl1/100ideasforRB](https://github.com/kvaykl1/100ideasforRB).
