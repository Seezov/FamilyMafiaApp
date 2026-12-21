# Public stats hub Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Everyone gets a «Статистика» header tab leading to `/stats/`, a page of 6 cards (one per stats page) with a teaser fact each.

**Architecture:** Facts are picked at build time by small pure helpers in `site/src/lib/stats-hub.ts` from the JSON the
stats pages already load (`loadIndex`, `loadRecords`, `loadTournaments`, `loadAllstars`, `loadPlayers` + `loadPlayer`).
The page is static Astro; no client script.

**Tech Stack:** Astro 7, TypeScript, vitest.

**Spec:** `docs/superpowers/specs/2026-12-21-public-stats-hub-design.md`

## Global Constraints

- No local `site/data`: verify with `npx vitest run`, `npx astro check`, then CI + the live site after push to `master`.
- Copy is Ukrainian. Card titles = the pages' own names: Рекорди, Огляд, Турніри, Річні турніри, Таймлайн клубу, Приріст клубу.
- Do not commit `assets/app_icon.png`; pull with `--autostash`.

## Review Focus

- A record table whose rows are not pre-sorted: the fact must follow `sortColumn`/`desc`, not row 0 → test in Task 1.
- An empty table (no rows) or a missing records key: the card shows without a fact, the build does not fail → test in Task 1.
- Player with a timeline entry of 0 games: not counted as a played season → test in Task 1.
- Phone width (≤ 560px): the header still fits 4 tabs; cards in one column → checked in Task 2 on the live site.
- Stats pages keep highlighting the «Статистика» tab → checked in Task 2.

---

### Task 1: Fact helpers

**Files:**
- Create: `site/src/lib/stats-hub.ts`
- Test: `site/src/lib/stats-hub.test.ts`

**Interfaces:**
- Produces:
  - `topRow(table: SiteTable | undefined): { name: string; value: string } | undefined` — the row that ranks first by
    `sortColumn` (numeric `s`, else `t`; `desc` respected; no `sortColumn` → row 0); `name` = cell 0 text
    (or cell 1 when `showRank` puts a rank in cell 0 — check the records JSON shape on the live page and pick one rule),
    `value` = the sort column's `t`.
  - `mostSeasons(players: { slug: string; name: string; timeline: { games: number }[] }[]): { name: string; seasons: number } | undefined` — seasons with `games > 0`; ties → first in input order.
  - `playersIn(seasonId: number, timelines: { seasonId: number; games: number }[][]): number`

- [ ] **Step 1: Write failing tests** `topRow picks by sortColumn desc`, `topRow ascending`, `topRow empty → undefined`,
  `topRow undefined → undefined`, `mostSeasons ignores 0-game seasons`, `playersIn counts only that season with games`.
- [ ] **Step 2:** `cd site && npx vitest run src/lib/stats-hub.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement the three functions.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(site): stats hub fact helpers`.

### Task 2: `/stats/` page, header tab, public podiums

**Files:**
- Create: `site/src/pages/stats/index.astro`
- Modify: `site/src/layouts/Base.astro` (nav, `adminNav`, `Props.active`)
- Modify: `site/src/pages/players/[slug].astro:22-24` (drop `ADMIN_GROUPS`)
- Modify: `CLAUDE.md` (Club growth line says «admin menu» → «Статистика»)

**Interfaces:**
- Consumes: Task 1 helpers.

- [ ] **Step 1: Base.astro** — add `'stats'` to `active`; `nav` gets `{ key: 'stats', label: 'Статистика', url: href('stats/') }`;
  `adminNav` keeps only Debug. The tab is current when `active` is `stats` or one of
  `overview | records | tournaments | allstars | timeline | growth`.
- [ ] **Step 2: Player page** — remove `ADMIN_GROUPS`; every group public, all counted in `total`.
- [ ] **Step 3: `/stats/` page** — `active="stats"`, title «Статистика». Grid of 6 `<a class="card">`, 1 column under
  640px, 2 at 640+, 3 at 1000+. Each card: title, one-line description, fact line (omitted when undefined). Facts:
  - Рекорди → `records/mvp/`: «Найдовша серія перемог: {name} — {value}» from `topRow` of the `streaks` category's
    default table (key built like `keyOf` in `records/[category].astro`); below it links to all categories
    (`records/<slug>/`, `label`).
  - Огляд → `overview/`: «Місто виграє {pct(club.cityWR)} ігор».
  - Турніри → `tournaments/`: «Найбільше призових: {name} — {value}» from `topRow(winners)`.
  - Річні турніри → `allstars/`: «Чемпіон {year}: {podium[0].t}» of the latest year.
  - Таймлайн клубу → `timeline/`: «Найбільше сезонів: {name} — {seasons}».
  - Приріст клубу → `growth/`: «У сезоні {latest title} грали {n} гравців» (use `ukCount` if a word form is needed).
- [ ] **Step 4:** `cd site && npx vitest run && npx astro check` → all pass, 0 errors.
- [ ] **Step 5:** Commit `feat(site): public stats hub and header tab`, `git pull --rebase --autostash`, push to `master`.
- [ ] **Step 6:** Wait for the `web.yml` run on that SHA (GitHub API `actions/runs?head_sha=`) → success.
- [ ] **Step 7:** Live check in Chrome: `/stats/` facts look right against the target pages; a stats page highlights
  «Статистика»; a player with tournament podiums shows them while signed out; at 390px width the header fits and cards
  stack.
