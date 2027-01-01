# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

> **Work on `master`.** It is the live branch (site deploys, app config). `feature/flutter_migration` is frozen but must not be
> deleted: released app builds read `remote_config.json` from it.

---

## Build Commands

API keys for remote seasons live in `assets/.env.json` (gitignored). Pass them via `--dart-define`:

```bash
flutter run                      # Run on connected device/emulator (bundled seasons only)
flutter run --dart-define=SHEETS_API_KEY=... --dart-define=REMOTE_CONFIG_URL=...   # With remote seasons
flutter build apk --debug        # Debug APK
flutter build apk --release --dart-define=SHEETS_API_KEY=... --dart-define=REMOTE_CONFIG_URL=...  # Release APK with remote
flutter analyze                  # Static analysis
flutter test                     # Unit tests
dart run build_runner build      # Regenerate freezed / json_serializable code
dart run build_runner watch      # Watch mode for code generation
flutter test tool/export_site_data_test.dart   # Export site JSON into site/data/ (needs assets/prefetched/ for remote seasons)
cd site && npm ci && npm run dev               # Stats site dev server (reads site/data/)
cd site && npm run build                       # What CI deploys: site/dist, plus link / key / player-page checks
dart run tool/prefetch_seasons.dart   # Snapshot remote seasons into assets/prefetched/ (needs SHEETS_API_KEY, REMOTE_CONFIG_URL env)
```

## Flutter Architecture

Riverpod + Dart, Jetpack-style layering.

**Layers:**
- `lib/constants/` — `season_constants.dart` (all season boundaries, formula thresholds, player exclusions with doc comments)
- `lib/screens/` — Flutter screens, each with a `_providers.dart` sidecar
  - `home/` — `HomeScreen` (season selector + per-season player rating list); split into `src/` parts: `loading_indicator`, `background_loading_banner`, `season_chips`, `season_header_card`, `player_card`
  - `players/` — `PlayersScreen` (grid of all players, tap → `PlayerProfileScreen`); `PlayerProfileScreen` split into `src/` parts: `accomplishments_section`, `season_chart`, `player_utilities`, `role_distribution_section`, `first_kill_section`, `best_moves_section`; `players_providers.dart` owns `playersListProvider`, `filteredPlayersProvider`, `playerSearchQueryProvider`, `playerAccomplishmentsProvider`
  - `dashboard/` — `DashboardScreen` (placeholder)
- `lib/repositories/` — Riverpod `StateNotifierProvider` singletons:
  `GamesRepository`, `PlayersRepository`, `RatingRepository`, `SeasonRepository`
- `lib/services/season_loader.dart` — computes ratings in background isolate, populates repositories; split into `src/` parts: `isolate_io`, `isolate_functions`, `data_filtering`, `game_parsing`, `player_rating`, `season_stats`, `percentiles`
- `lib/services/rating_formulas.dart` — pure public functions for all rating calculations (testable independently)
- `lib/services/season_data_service.dart` — orchestrates bundled vs remote season loading
- `lib/services/sheets_service.dart` — Dio-based Google Sheets API v4 wrapper (with `SheetsException` validation)
- `lib/services/season_cache_service.dart` — caches remote season data + remote config locally
- `lib/providers/app_providers.dart` — `appDataProvider` (3-phase: fetch configs → load JSONs → compute), `loadedSeasonConfigsProvider`
- `lib/models/` — Dart models (freezed + json_serializable):
  `Game`, `Player`, `RatingPlayerStats` (@freezed), `SeasonStats`, `SeasonConfig`, `YearStats`, `PlayerPlacements`, `SlotStats`, `Stats`, `BestMoves`
- `lib/enums/` — `Role`, `Season` (0–28, with `toConfig()` extension), `GameValues`
- `lib/extensions/` — `double_extensions.dart`, `list_extensions.dart`

Bundled seasons from `assets/raw/*.json`. Remote seasons from Google Sheets API (cached locally via `path_provider`).

## Flutter Data Flow

1. `seasonConfigsProvider` fetches remote config (GitHub raw JSON) → fallback: cached → bundled-only
2. `appDataProvider` watches configs, loads each season JSON via `SeasonDataService` (bundled or remote+cached)
3. `SeasonLoaderService.loadAll()` runs CPU work in a background isolate → populates all repositories
4. `RatingRepository` / `SeasonRepository` hold pre-computed `RatingPlayerStats` / `SeasonStats`
5. `loadedSeasonConfigsProvider` holds the list of successfully loaded `SeasonConfig`s for UI
6. Screen-level providers (e.g. `selectedSeasonProvider`, `seasonGamesProvider`) derive view data from repositories
7. Screens are `ConsumerWidget`s that `ref.watch` their providers

## Navigation

`main.dart` uses a `NavigationBar` + `IndexedStack`; the tabs come from
`appTabsFor` in `lib/navigation/app_tabs.dart` — six on mobile, four on the web
(Chat and Debug are mobile-only):
- **Season** (`HomeScreen`) — per-season player rating list (season chips + expandable player cards)
- **Players** (`PlayersScreen`) — full player roster grid with search and tap-through to `PlayerProfileScreen`
- **Dashboard** (`DashboardScreen`)
- **Records** (`RecordsScreen`)
- **Chat** (`ChatScreen`, mobile only) — Gemini chat
- **Debug** (`DebugScreen`, mobile only)

> **"Players screen"** always refers to `PlayersScreen` (`lib/screens/players/players_screen.dart`), not `HomeScreen`.

- **Historical club sheets:** index of every season / cup Google Sheet in `docs/sheets-archive.md` (archive sheet «Family Mafia Archieve»).

## Web site

Deployed to https://familymafia.club/ (GitHub Pages custom domain; DNS at Porkbun) by `.github/workflows/web.yml`
(push to `master`, nightly, or "Run workflow"). `flutter test` runs in its own parallel job (`flutter-test`): the
deploy does not wait for it, so check that job for red after a Dart change. `site/node_modules` is cached by lockfile.

- The site is a static Astro project in `site/`, **not** the Flutter web build. Its data is
  JSON computed by the app's own providers: `tool/export_site_data_test.dart` loads every
  season through `loadSiteContainer()` (`lib/site_export/`) and `writeSiteData` writes
  `site/data/` (gitignored). Every table is exported display-ready (`SiteTable`), formatted
  in Dart like the app's widgets; the site only lays out and sorts.
- Adding a stat to the site = add it to the matching `lib/site_export/*_export.dart` and
  render it in `site/src/`. The app UI is unaffected.
- The build has **no API keys**: the export overrides `envJsonProvider` to `{}` and reads
  remote seasons + config from the `assets/prefetched/` snapshot; `site/scripts/check-dist.mjs`
  fails the build if `AIza` appears, an internal link is broken, or a player has no page.
- Player URLs are `/players/<slug>/`, transliterated from the display name (`slugs.dart`);
  renaming a player changes the URL.
- **Game browser:** `/season/N/games/` shows every parsed game (rating and non-rating) from
  `site/data/games/N.json` (`lib/site_export/games_export.dart`; `browserGames` re-parses each
  season's JSON — the repositories hold rating games only). Host comments, event labels and
  «Стіл N» come from the raw sheet rows via `lib/services/sheet_game_extras.dart`; if a season's
  anchors don't match its games the extras are dropped (alignment test names the season).
- **«Редагувати» on the games page:** for seasons 32+ a card gets an edit link when the browser's `fm-host` flag (host
  name, set by the Firebase pages' sign-in like `fm-admin`) matches the card's host, or `fm-admin` is set. It opens
  `/host/?season=N&edit=<card id>`; `findByCardId` maps the card id (`g-<date>-<table>-<n>`, n by gameNumber) back to the
  Firestore game (`site/src/lib/hosting/edit-link.ts`). Rules still decide who may save.
- `web/`, `WebFrame` and the `kIsWeb` branches still exist in the app but are no longer deployed.
- GitHub disables `schedule` workflows in public repos after 60 days without
  repo activity; if the nightly build stops, re-enable it in the Actions tab.
- **Game hosting (season 32+):** hosts record games on `/host/` (Firebase Auth + Firestore,
  project `familymafiaapp`, rules in `firestore.rules`, tests in `firebase/rules-test/` — run
  with `JAVA_HOME="/c/Program Files/Android/AndroidStudio/jbr"` and its `bin` on `PATH`). Seasons with `"source": "firestore"` are read over
  REST by `FirestoreService`; `games-watch.yml` rebuilds the site hourly when a `profiles` document or
  `meta/state.updatedAt` changed. Hosts are managed in the Firestore console
  (`hosts/{email}` = `{name, admin, finance}`; `finance` is optional). Rules are published from the console's Rules tab.
- **Marathons / series / minicaps:** on `/host/` («Марафон / серія / мінікап») a host picks type (`marathon`, `series`,
  `minicap`), date, games and 10 players; a random Latin
  square gives each player a new seat every game (`site/src/lib/hosting/seating.ts`), saved in Firestore `series`. In the
  game form the host picks «Марафон · гра N»: seats are filled and the game gets that `label` (shown on the games page;
  `firestore_games.dart` reads it). The games are ordinary season games.
  «Заміна» (any host) puts the incoming player on the outgoing one's seats from game N on (`substitute`, `subs` list).
  «+1 гра» (any host) appends one game (`extraRound`): within the current block of 10 games everyone gets a seat they
  have not had (a substitute inherits the seats of the one replaced); the rules allow exactly +1 round, earlier rounds and
  players unchanged, 20 max.
  `/marathons/` ranks each event (games of one evening with that label) by the sum of «Разом», no nominations
  (`site/src/lib/marathons.ts`); the season page gets a «Марафони» tab when the season has one.
  Minicaps are ranked there too but are not annual-rating events (`/annual/edit/` skips them); they reach
  `/tournaments/` only through the `/debug/` candidates, like marathons.
- **Telegram alerts:** `notify.yml` (cron twice an hour; GitHub skips many scheduled runs on this repo) runs `site/scripts/notify-telegram.ts`:
  pending `claims` and `appeals` go to the admins' chat once each. Secrets `FIREBASE_SA` (read-only
  service account), `TG_TOKEN`, `TG_CHAT`; sent keys live in the Actions cache.
- **Tournaments:** `/debug/` (admins, Google sign-in) edits Firestore `config/club` — tournaments,
  rejected candidates, final thresholds (`gameLimits`); rules in `firestore.rules`. The app reads it
  over REST (`FirestoreService.fetchClubConfig`, cached); the build reads the
  `assets/prefetched/club_config.json` snapshot. Saves bump `meta/state`, so the site rebuilds within
  an hour.
- **Annual rating:** `/annual/` (+ `/annual/<year>/`) from `site/data/annual.json`
  (`lib/site_export/annual_export.dart`, formulas in `lib/services/stats/annual_rating.dart`, TS port in
  `site/src/lib/annual/points.ts`, both checked against `test/fixtures/annual_points_cases.json`). External
  tournaments, series and marathons are Firestore `events/{id}`, edited by admins on `/annual/edit/`;
  prefetch snapshots them into `assets/prefetched/annual_events.json`. Club seasons from S28 are added by
  the export once finished (main league 1…N, small league top 5 as 101–105, year of the season's last month).
  2024–2025 came from the sheets once (`tool/import/`).
  Rules (club post for 2026): sum of the 12 best results; equal points → more top-3 places ranks higher; from 2026
  only the 2 best online events count (online = «online/онлайн» in the event name); only club members (EG club
  «Family Mafia Club») are entered. Series: a stage = `series`; a semifinal = `tournament` with the semifinal's stars
  and player count; a final = `tournament` with 5★ and 20 players.
  Events of one series share a `league` (set on `/annual/edit/`): a player's semifinal + final + best stage of that
  league are summed into one of the 12 results; other stages count apart; top-3 still counts per event.
- **All-star tournaments («Річні турніри»):** `/allstars/` (+ `/allstars/<year>/`) from
  `site/data/allstars.json` (`lib/site_export/allstars_export.dart`). Source is the committed
  `assets/raw/allstars.json`: Royal Battle '19 and FAS 2022–2023 written once from the sheets by
  `tool/import/make_allstars.py` (final table as is + games for the nominations, computed by
  `lib/services/stats/allstars_nominations.dart` the federation's way); FAS 2024+ copied by hand from
  emotion.games results pages with their official nominations, names in the roster's spelling. A new
  year = append an entry by hand (`"games": []`, `"nominations"` from the federation page).
- **Player list:** Firestore `config/players` (`{players: [{name, nicknames}]}`, ordered — the app numbers
  players by position) is the roster; admins edit it on `/players/edit/` (add, nicknames, rename keeps the
  old name as a nickname, merge, unresolved game names from `site/data/unresolved.json`). Validation in
  `lib/models/roster.dart` and `site/src/lib/roster/roster.ts` (shared fixture `test/fixtures/roster_cases.json`).
  Prefetch snapshots it to `assets/prefetched/players.json` in the old `players.json` shape; the app reads it
  live → cached → bundled `assets/raw/players.json` (now only a fallback). Profiles follow renames through
  `aliases` in `site/data/players.json`.
  Edit it only on `/players/edit/`: the rule accepts any list, but the build fails on a clash or a
  malformed entry, so a console edit can stop every deploy. Colliding player slugs are `<slug>-<n>` (n by
  list order), never the id, so merges do not move URLs.
- **Federation profiles:** `cd site && node scripts/find-federation-players.ts` (manual, 10–20 min) finds candidate
  profiles of every roster name/nickname on imafia.org, emotion.games (club 13), fiim.world and mafgame.org (club 9)
  and writes the committed `assets/raw/federation_candidates.json` (a federation that fails keeps its old candidates).
  Admins confirm them on `/federations/edit/` (baked from that file) → Firestore `config/federations`
  (`links[player][fed] = ids`, `rejected[player] = ["fed:id"]`, keyed by roster name; rename/merge on `/players/edit/`
  moves them in the same transaction). Parsers in `site/scripts/federations/` are tested on saved pages in `fixtures/`.
  Spec `docs/superpowers/specs/2026-10-27-federation-players-design.md`.
- **Federation games:** `/players/` has a «Season games / + Tournaments» toggle (`?t=1`) that adds the federation tournament
  games of confirmed profiles to Games and WR. Only the nightly `web.yml` run (or "Run workflow" with `federations` checked)
  runs `site/scripts/fetch-federation-games.ts`: it downloads every tournament of every linked profile into `site/.fedgames/`
  (gitignored, kept in the Actions cache `fedgames-*` saved on master; other builds restore it), skips tournaments that
  ended more than two days ago and are cached, and stops after `FED_BUDGET_MIN` (12) minutes — a cold cache fills over
  a night or two. fiim is frozen: it answers CI with 403 (Cloudflare) and the club no longer plays there, so CI fetches
  `FED_ONLY=eg,imafia,mafgame` and copies the one-off home fetch `site/fiim-history/` (`FED_ONLY=fiim
  FED_CACHE_DIR=fiim-history`) into the cache. Every build runs `scripts/federation-games.ts` (cache + `data/games/*.json` + live `config/federations`
  → `data/federation_games.json`): a game whose 10 seats (player + role) all match a club rating game is a duplicate at
  any date; 7–9 matching seats within ±3 days of the tournament is a possible duplicate, left out until an admin decides on
  `/federations/edit/` (`config/federations.gameDecisions`, the save bumps `meta/state`); the same game on two federations
  counts once. Matching in `site/src/lib/federations/games.ts`, parsers in `site/scripts/federations/games-parse.ts`
  (fiim serves Ukrainian or Russian; both parse). Spec `docs/superpowers/specs/2026-10-28-federation-games-design.md`.
- **Federation achievements:** public page `/federations/achievements/` (a tile on `/stats/`) lists podium places, year-end tournaments (`ANNUAL` in `lib/federations/achievements.ts`)
  (personal, team) and nominations of linked players per federation. The nightly fetch also stores `r/<fed>-<id>.json`
  (places 1–3 + nomination winners) and `p/fiim-<id>.json` (profile nick) in `site/.fedgames/`; every build runs
  `scripts/federation-achievements.ts` (cache + live `config/federations` → `data/federation_achievements.json`, empty on any
  error). Match by profile id; fiim people without an id match by `normNick` of the linked profile's nick. Logic in
  `site/src/lib/federations/achievements.ts`.
- **Seasonal themes:** `site/src/lib/themes/themes.ts` `SEASONS` (id, `MM-DD` window, optional `fx`,
  `favicon`). A head script in `Base.astro` sets `<html data-season>` in the browser by date (preview: `?season=<id>`,
  `?season=off`; kept per tab), so no rebuild is needed when a window opens. A new theme = an entry + `styles/themes/<id>.css`
  (+ decor in `components/SeasonDecor.astro`, class `sd sd-<id>`; + a particle kind in `lib/themes/fx.ts`). New Year: hat on
  the logo (click → blizzard), garland, snow (❄ button turns it off, `fm-fx-off`), favicon, `YearBanner` on the newest season
  page → `/year/<year>/` facts (`lib/themes/year.ts`). Not to be confused with `lib/seasons/` (club seasons).
- **Player profiles:** `/account/` (Google sign-in → claim a player → admin approves on
  `/account/admin/` → nick + avatar). Firestore `claims/{uid}` (private) and
  `profiles/{playerKey}` (public; `playerKey` = lower-cased, URI-encoded display name).
  `site/scripts/fetch-profiles.ts` runs before `astro build`, writes `data/profiles.json` and
  `public/avatars/` (gitignored); components show nicks via `PlayerName.astro`. Changes appear
  after the next build (games-watch, ≤ 1 h). Rules for both live in `firestore.rules`.
- **Appeals:** approved players appeal for an additional point on `/account/` — only their own seat in a
  rated game of the current club season (Firestore games, 32+). Firestore `appeals/{gameId}_{uid}`
  (owner + admins read). Admins decide on `/account/admin/` (accept / partial / reject); accept and
  partial **replace** the seat's `additional` with the granted value (the player asks for the доп they expect, which
  must be higher than the current one) and add a «Апеляція: доп A → B» comment in the same transaction, then bump
  `meta/state`. «Історія» filters by player, host, status, season (URL query)
  with per-host totals. Logic in `site/src/lib/appeals/`; rules in `firestore.rules`.
- **Club growth:** `/growth/` (admin menu) — newcomers per season and who stayed, from `data/games/*.json`.
  Rules in `site/src/lib/growth.ts`: stayed = 3+ game days with one 7+ days after the first (keeps series/tournament
  guests out regardless of weekday); players of the first season with games are the baseline, not newcomers.
  Cohorts: share of a season's newcomers active (3+ game days) 0…12 seasons later.
- **Attendance & debts:** `/season/N/attendance/` (public) lists who played each game day from
  `games/N.json`. `/payments/` («Фінанси») is for finance users only: `hosts/{email}.finance == true`, set in the
  console (admins are not implicitly finance). One block per evening from the Firestore games (seasons 32+): a player is
  charged once per game day by status (`payments/config.statuses` maps player → status; status prices live in
  `payments/config.prices.statuses`: С/Ш 100, Переселенець 50, Організатор/Військовий 0; «Повна» = weekday price, Saturday
  200; 1 game = 50, or the status price if lower (Організатор/С/Ш_new/Військовий pay 0); special evenings by event type/price). Status, due and game count are frozen in `paymentDays/{date}` on
  save (a changed game count un-freezes the due with a warning); «Перерахувати» re-prices. Payment columns: cash, card,
  subscription, free; a row with money stores its receiver. Organizer pay = `orgPerPlayer` × players with 2+ games + half
  of it per 1-game player, players with status «Організатор» excluded. Opening balances (`config.opening`) +
  `config.fromDate` start the ledger; payments in `paymentRecords`. Once `fromDate` is set, each load/save the page writes
  changed `playerDebts/{playerKey}` snapshots (read rule: approved claim with that key and the same roster `player`);
  «Мої борги» on `/account/` reads the player's own and shows evenings from the next Kyiv day.
  Cutover order: set `finance` on `hosts/{email}` → open `/payments/` → set fromDate, opening balances, statuses, Sunday
  price → save → snapshots go out (none are written while `fromDate` is empty). Code: `site/src/lib/payments/` (`payments.ts` pure,
  `store.ts`, `render.ts`, `mine.ts`), `site/src/scripts/payments.ts`; rules in `firestore.rules`; spec
  `docs/superpowers/specs/2026-12-12-finance-evenings-design.md` (supersedes `2026-10-27-payments-design.md`).
  **Рух коштів** `/payments/cash/` (tabs «Вечори | Рух коштів», `components/FinanceTabs.astro`): balance of cash and card from
  `config.fromDate` = `payments/cash.opening` + saved evenings' cash/card + repayments with a `method` + manual `cashEntries`
  (income / expense / cash↔card transfer, fixed categories in `site/src/lib/cash/categories.ts`) − expenses; bank and jar
  amounts are typed into `payments/cash.accounts` (`inCard` ones must equal the card balance: «Перевірка»). Unsaved evenings
  and repayments without a method are listed, not counted. Organizer/judge pay and bank commission are manual expenses.
  On «Боржники» each row has «Оплата» (repayment, method required; old records get the method set later — the only update
  the rules allow) and «+ Борг» (sets `config.opening[player]`). Code `site/src/lib/cash/` (`cash.ts` pure, `store.ts`,
  `render.ts`), `site/src/scripts/cash.ts`; spec `docs/superpowers/specs/2026-12-15-finance-cash-flow-design.md`.
  **P&L** `/payments/pnl/` (third tab, read-only): per category per month from `fromDate` — evenings (cash+card of saved
  evenings), repayments with a method, manual `cashEntries` by category; result = income − expenses; «Недоотриманий дохід»
  (free rows' due + organizers × 100) and the computed organizer pay are shown outside the result. Logic
  `site/src/lib/cash/pnl.ts`, spec `docs/superpowers/specs/2026-12-15-finance-pnl-design.md`.
  **Абонементи** `/payments/subs/` (fourth tab): Firestore `subscriptions` (player, type, bought, price, evenings, days,
  method, receiver, freeze, before = evenings played before the site) and `freeGrants` (banked free evenings: count, reason,
  given, until), finance-only. Types/prices in `SUB_TYPES` (`site/src/lib/subs/subs.ts`); end = bought + days, a freeze
  pauses 7 days. Played evenings are not typed: saved evenings with «Абон.» go to the player's earliest-bought subscription
  covering the date with evenings left; «Безкошт.» = `з банку` goes to the grant expiring first. Unmatched marks are
  warnings in the evening block, which also shows «абонемент: лишилось N» / «банк: N» and a «З банку» button. Sales
  (price > 0, from `fromDate`) are automatic «Абонементи» income in «Рух коштів» and P&L (no longer a manual category).
  Spec `docs/superpowers/specs/2026-12-15-finance-subscriptions-design.md`.
- Running the prefetch locally leaves a ~650 KB snapshot in `assets/prefetched/`
  that also goes into local release APKs (no secrets, just data). Before a
  release APK: `rm assets/prefetched/season*.json assets/prefetched/remote_config.json`.

## Adding a New Season

**Club seasons (32+):** admins create them on `/seasons/edit/` (Firestore `config/seasons`: title,
small-league minimum, start date; id = last + 1). The prefetch appends them to the `remote_config.json`
snapshot and snapshots their games; the app appends them in `parsedConfigProvider` (live → cache).
A season with no games yet is skipped by the app and the site; `/host/` offers it from its start date.
`remote_config.json` keeps seasons 0–31 — do not add new seasons there.

**Bundled (offline):**
1. Add the season JSON to `assets/raw/`
2. Add a new entry to `lib/enums/season.dart` with correct `id`, `title`, `jsonFile`, `gameLimit`, and `gamesMultiplier`

**Remote (Google Sheets, no app update needed):**
1. Create a Google Sheet with game data in the expected column format
2. Add the season entry to the remote config JSON hosted on GitHub:
   ```json
   {"id": 29, "title": "Season 29", "gameLimit": 60, "gamesMultiplier": 0.0,
    "source": "remote", "spreadsheetId": "1aBcD...", "sheetName": "Sheet1", "range": "A:J"}
   ```
3. The app fetches the updated config on launch and loads the new season from Sheets

**Main-league threshold:** new seasons use `"gameLimitRule": "top3"` with no `gameLimit`: while the
season is played (calendar quarter, `seasonInProgress`) the threshold follows the sheet formula
(top-3 rating-game counts averaged × 0.6 − 5; main league = games ≥ it); after it ends, the admin's
value from Firestore `config/club.gameLimits` (set on `/debug/`) or the rounded-up formula. Seasons
without the rule keep their fixed `gameLimit`.

## Game Rules

The game is Mafia (10-player social deduction). Official tournament rules reference: `.claude/projects/C--Users-user-AndroidStudioProjects-FamilyMafiaApp/memory/game_rules.md`

This app is for **club play**, not tournaments. The core game mechanics (roles, phases, voting, night actions) are the same, but **rating calculations differ** from the official tournament system. See `lib/services/rating_formulas.dart` for the actual club rating formulas used in the app.

## Key Stack

- Dart / Flutter 3.x, Material 3
- Riverpod 2.6.1, freezed + json_serializable (KSP-equivalent via build_runner)
- Dio 5.x (HTTP + Google Sheets API)
- path_provider (local caching of remote seasons)
- minSdk 29

## Testing

```bash
flutter test                                        # All tests
flutter test test/services/rating_formulas_test.dart # Rating formula unit tests
```

## Conventions

- Magic numbers live in `lib/constants/season_constants.dart` with doc comments
- Large files use `part`/`part of` with parts in a `src/` subdirectory
- Rating formulas are standalone public functions in `rating_formulas.dart` (not private, for testability)

---

## Legacy Android Code

The original Kotlin/Jetpack Compose app is only in git history, before the Flutter migration.
Architecture: MVVM + Hilt DI, Retrofit for Google Sheets API, JSON from `res/raw/`.
