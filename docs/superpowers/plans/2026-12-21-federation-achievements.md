# Federation achievements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin page «Турнірні досягнення» listing club players' federation podiums (personal, team) and nomination wins, one section per federation.

**Architecture:** Pure parsers turn each federation's results page into `FedResults`; the nightly fetch caches them
(`r/` in the federation cache); a build step joins them with `config/federations` links into
`data/federation_achievements.json`; an Astro page renders it.

**Tech Stack:** Node 24 TS scripts (`node scripts/x.ts`, type stripping), vitest, Astro 7.

**Spec:** `docs/superpowers/specs/2026-12-21-federation-achievements-design.md` (recon: `2026-12-21-federation-achievements-recon.md`)

## Global Constraints

- Scripts follow `site/scripts/fetch-federation-games.ts` / `federation-games.ts` style: never fail the build or the nightly run; problems are warnings.
- Parsers are pure, tested on saved pages in `site/scripts/federations/fixtures/results/` (already copied there; trim a fixture to the sections the parser reads if it is over ~300 KB, keeping the markup exact).
- Only places 1–3 and nomination winners (rank 1) are stored.
- No local `site/data`: verify with `cd site && npx vitest run && npx astro check`.
- Copy is Ukrainian. Never stage `assets/app_icon.png`. Commit trailer:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` / `Claude-Session: https://claude.ai/code/session_01NgwLNadxAcCMtyz1134Hxx`.

## Review Focus

- A tournament still running / not closed (mafgame `stats` null, eg no places): parser returns empty podium, not a throw → Task 1/2 tests.
- Ties in a nomination (imafia 0.8/0.8): winner = first listed only → Task 1 test.
- fiim page in Russian vs Ukrainian (same player, different nick): matching uses the stored profile nick fetched in the same session language → Task 3/4.
- A club player linked to two profiles of one federation: achievements not doubled → Task 4 test.
- A personal place that is also a team member's podium: both rows shown (personal and team are different achievements) → Task 4 test.

---

### Task 1: `FedResults` type, emotion.games and imafia parsers

**Files:**
- Create: `site/scripts/federations/results-parse.ts`, `site/scripts/federations/results-parse.test.ts`
- Modify: `site/src/lib/federations/games.ts` (export the `FedResults` type next to `FedTournament`)

**Interfaces:**
- Produces:
  ```ts
  export interface FedPerson { id?: string; nick: string }
  export interface FedResults {
    fed: Fed; tournamentId: string; name: string; date: string; // date = last day, YYYY-MM-DD
    personal: (FedPerson & { place: number })[];                  // places 1–3
    teams: { place: number; name: string; members: FedPerson[] }[]; // places 1–3; [] when not a team tournament
    nominations: (FedPerson & { title: string })[];               // winners only
  }
  parseEgResults(jsonInfo: any): FedResults
  parseImafiaResults(html: string, id: string): FedResults
  ```
- Titles: eg `is_mvp`→«MVP», `is_best_red`→«Кращий червоний», `is_best_mafia`→«Краща мафія», `is_best_killed`→«Кращий вбитий».
  imafia: «MVP», `Кращий "Мирний"`→«Кращий мирний», «Кращий шериф», «Краща мафія», «Кращий дон», «Кращий гравець команди Місто», «Кращий гравець команди Мафія», «Найвбиваніший гравець».

- [ ] **Step 1:** Tests on `eg-json-info-716.json`: Шредер (profile 25) is a nomination «MVP» winner; team podium has 3 teams with members by `profile_id`; personal podium = 3 rows with places 1,2,3. On `imafia-tournament-1760.html`: MVP winner Sakura (`/u/` id from the link); personal 1st Аглая; `teams` = []. On `imafia-team-1398.html`: `teams` has places 1–3 with member ids; personal 1st present. A ties case: only the first listed name wins.
- [ ] **Step 2:** Run `cd site && npx vitest run scripts/federations/results-parse.test.ts` → FAIL.
- [ ] **Step 3:** Implement (reuse the HTML helpers style of `games-parse.ts`; eg `name`/`date` from `info`, date = start + `time_duration` − 1 days, same as `parseEgInfo`).
- [ ] **Step 4:** Same command → PASS; then full `npx vitest run`.
- [ ] **Step 5:** Commit `feat(site): federation results parsers — emotion.games, imafia`.

### Task 2: fiim and mafgame parsers, fiim profile nick

**Files:**
- Modify: `site/scripts/federations/results-parse.ts`, `results-parse.test.ts`

**Interfaces:**
- Consumes: `FedResults`, `FedPerson` (Task 1).
- Produces: `parseFiimResults(html: string, id: string): FedResults` (people by nick, no id; `[reg№] Nick` → nick without the reg number; team members from the `#players` pane grouping), `parseMafgameResults(html: string, id: string): FedResults` (ids = `user_id`; titles `mvp`→«MVP», `mv_red`→«Кращий червоний», `mv_black`→«Кращий чорний», `mv_sheriff`→«Кращий шериф», `mv_don`→«Кращий дон», `most_killed`→«Найвбиваніший»), `parseFiimProfileNick(html: string): string` (from «Профиль игрока - X» / «Профіль гравця - X»).

- [ ] **Step 1:** Tests: fiim 1479 → nominations MVP «Блукач»/«Скиталец» per fixture language, best black «Марі»; personal podium 3 rows; teams []. fiim 1555 → teams podium of 3 with ≥1 member nick each. mafgame 842 → MVP winner user 1601, «Кращий чорний» user 3041. mafgame 672 → teams podium from `rating.team_results` with member ids; personal 1–3. `parseFiimProfileNick` on `fixtures/games/fiim-user-14478.html` → «Луиза».
- [ ] **Step 2–4:** fail → implement → pass (full suite once).
- [ ] **Step 5:** Commit `feat(site): federation results parsers — fiim, mafgame`.

### Task 3: Nightly fetch writes results

**Files:**
- Modify: `site/scripts/fetch-federation-games.ts` (+ its existing test file if present; else add `site/scripts/fetch-federation-games.test.ts` cases with a fake `fetch`)

**Interfaces:**
- Consumes: Task 1–2 parsers.
- Produces in the cache dir: `r/<fed>-<tournamentId>.json` (`FedResults`), `p/fiim-<profileId>.json` (`{ "nick": string }`).

- [ ] **Step 1:** Tests with a fake fetch: a tournament job writes `r/…` once; a cached, settled (`date` < now − 2 days) results file is not fetched again; an unsettled one is; a fiim profile writes `p/fiim-<id>.json`; a parser throw is a warning, not a crash; budget still respected.
- [ ] **Step 2–4:** fail → implement (results are a second loop over the same `jobs`, one per tournament — fiim jobs are per user, dedupe by tournament id; URLs per the spec table) → pass.
- [ ] **Step 5:** Commit `feat(site): nightly fetch stores federation tournament results`.

### Task 4: Build step, page, admin menu

**Files:**
- Create: `site/src/lib/federations/achievements.ts` (+ test), `site/scripts/federation-achievements.ts`, `site/src/pages/federations/achievements.astro`
- Modify: `site/package.json` (`build`: run `node scripts/federation-achievements.ts` after `federation-games.ts`), `site/src/lib/data.ts` (`loadFedAchievements`, missing file → empty), `site/src/layouts/Base.astro` (admin menu «Турнірні досягнення», key `achievements`), `CLAUDE.md` (one bullet under Web site)

**Interfaces:**
- Produces:
  ```ts
  export interface Achievement { fed: Fed; date: string; tournament: string; tournamentId: string; player: string; slug?: string;
    kind: 'personal' | 'team' | 'nomination'; place?: number; title?: string; team?: string }
  export function achievements(results: FedResults[], doc: FedDoc, fiimNicks: Record<string, string>, slugOf: (player: string) => string | undefined): Achievement[]
  ```
  `doc.links[player][fed]` = profile ids. Match by id; fiim by `normNick(fiimNicks[id]) === normNick(person.nick)`. One row per (player, tournament, kind, place/title); newest first.
- File `data/federation_achievements.json`: `{ generatedAt: string; items: Achievement[] }`.

- [ ] **Step 1:** Tests for `achievements`: id match per kind; fiim nick match; two linked profiles of one fed → no duplicate rows; personal + team for the same tournament → two rows; unlinked people ignored.
- [ ] **Step 2–4:** fail → implement → pass. The script mirrors `federation-games.ts` (live `config/federations` via `politeGet(FED_DOC_URL)`, cache dir `FED_CACHE_DIR`, writes an empty file on any error).
- [ ] **Step 5:** Page: eyebrow «Адмін», h1 «Турнірні досягнення», one `Panel` per federation (`FED_TITLES`), table Дата · Турнір (link to the federation tournament URL) · Гравець (`PlayerName` when slug) · Досягнення («1 місце», «2 місце · команда {team}», nomination title). Empty federation → «Досягнень ще немає.» Note under the title: data updates nightly.
- [ ] **Step 6:** `npx vitest run && npx astro check` → pass, 0 errors. Commit `feat(site): «Турнірні досягнення» admin page`.
