# Federation tournament achievements (`/federations/achievements/`)

## Why
Admins want one place listing what club players won in federation tournaments: personal and team prize places and
«кращий X» nominations, one section per federation.

## Approaches
- **Nightly fetch stores each tournament's results; the build turns them into a JSON the page renders** — picked.
  Fits the existing federation games pipeline (cache in the Actions cache, polite fetch, time budget).
- Fetch in the browser — not possible: the federation sites do not allow cross-site requests.
- Personal places from the profile pages (0 extra requests) — dropped: the tournament results already carry personal
  places for everyone, so one source per tournament is simpler and matching is the same for all three kinds.

## Sources (recon: `2026-12-21-federation-achievements-recon.md`, fixtures in `site/scripts/federations/fixtures/results/`)
| Fed | URL | Personal | Team | Nominations (winner = rank 1 only) |
|---|---|---|---|---|
| eg | `api-v1.emotion.games/tournament/tournaments/json_info/{id}` | `participants[].place` | `team_place`, `team_name` | `is_mvp`, `is_best_red`, `is_best_mafia`, `is_best_killed` |
| imafia | `imafia.org/tournament/{id}` | personal table | «КОМАНДНИЙ ЗАЛІК» `#table_results_final` with `/u/ID` members | «Номінація / Гравці» table, first link wins |
| fiim | `fiim.world/tournaments/{id}` (plural) | «Финальные игры» table, else «Квалификационные» | «Командный зачёт» + `#players` team grouping | `.tournament-stats-row`, `span.most-valuable-1` (nick) |
| mafgame | `mafgame.org/tournaments/{id}/results` (Inertia `data-page`) | `rating.results[stage].rows` order | `rating.team_results` / `rating.teams` / `players[stage][pid].team_id` | `tournament.stats` `*_1_user_id` |

## Design
- `FedResults` per tournament: `{ fed, tournamentId, name, date, personal[], teams[], nominations[] }`, podium (places
  1–3) and nomination winners only. People carry the federation player id where the page has one, else the nick
  (fiim). Nomination titles normalised to Ukrainian («MVP», «Кращий мирний», «Кращий шериф», «Краща мафія»,
  «Кращий дон», «Кращий червоний», «Кращий чорний», «Кращий вбитий» / «Найвбиваніший», imafia's «Кращий гравець
  команди Місто/Мафія»).
- Nightly `fetch-federation-games.ts`: for every tournament it already lists, also writes `r/<fed>-<id>.json`;
  skipped once cached and settled (same 2-day rule). For fiim it also stores each linked profile's nick
  (`p/fiim-<id>.json`) from the profile page it already fetches, for nick matching.
- Build step `scripts/federation-achievements.ts` (in `npm run build` after `federation-games.ts`, never fails the
  build): cache + live `config/federations` links → `data/federation_achievements.json`: per federation a list of
  `{ date, tournament, tournamentId, player (roster name), slug, kind: 'personal' | 'team' | 'nomination', place?,
  title?, team? }`, newest first.
- Page `/federations/achievements/` «Турнірні досягнення» in the admin menu: one Panel per federation, table
  Дата · Турнір (link to the federation page) · Гравець · Досягнення («1 місце», «2 місце · команда X», «Кращий шериф»).
  Admin-only by the menu, like the other admin pages (opens by URL).

## Non-goals
Player pages, ratings, nomination runners-up (2nd/3rd), federation-side prize money.

## Risks
- fiim names are nicks in the page language: matched with `normNick` against the stored profile nick.
- First night fetches old tournaments' results within the 12-minute budget; the list fills over a night or two.
- fiim pages are ~1.5 MB.
