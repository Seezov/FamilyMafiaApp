# Federation achievements recon (2026-12-21)
All plain GET with UA "Mozilla/5.0 (research)", no blocking seen on any of the 4 sites. Samples in fed-samples/.

## emotion.games (API https://api-v1.emotion.games) - BEST CASE, 0 extra requests
- Already fetched `tournament/tournaments/json_info/{id}`: besides `info` (has `team_size`) it has `participants[]` with, per player:
  `place` (personal), `team_id`, `team_name`, `team_place`, `points`, `is_mvp`, `is_best_red`, `is_best_mafia`, `is_best_killed`.
  Sample (716, Seezov id 87): place 5, team_id 366, team_name "Хто з'їв торт? ", team_place 5, all is_* false.
  Шредер (25): place 15, team_place 7, is_mvp true.  (fixtures/eg-tournament_tournaments_json_info_716.json)
- Player JSON `year_points/player/{id}`.tournaments[].place = PERSONAL place (Шредер: 15 in 716, while team_place is 7). No team place there.
- Extra endpoint (optional) `tournament/tournaments/results_tab/{id}` (24 KB): `is_team_tournament`, `tables.teams.rows[]` {team_id, team_name, players[{profile_id,nickname}], total, place},
  `tables.combined.rows[]` {profile_id, place, total..}, `nominations` {mvp,best_mafia,best_red,best_killed: [top3 {profile_id,nickname,value}]}.
  Nominations here are top-3 (so is_* flags = rank 1; a 2nd/3rd place nomination only exists here). Seezov was 3rd in mvp and best_mafia in 716.
- 404: standings, teams, nominations, rating_tab. `tournaments/716` returns only players_with_status.
- Gap: no nominations other than MVP / best red / best mafia / best killed (no sheriff/don). Qualifier/final split: `tables.qualifiers` null in 716.

## fiim.world - personal place on the profile (0 extra); nominations + team place need the tournament page (+1 GET)
- Public tournament page `https://fiim.world/tournaments/{id}` (NOT /tournament/..; ~1.5 MB HTML, 200). Tabs: general, regulations, players, games, scores (MWT points), results (Турнирные таблицы), appeals.
- `#results` pane (server-rendered, no ajax):
  * Stats block `div.tournament-stats-row`: "Самый результативный игрок" / "...красный" / "...чёрный" / "Cамый убиваемый" -> `span.most-valuable-1` = winner "Nick (value)", `span.most-valuable-other` = 2nd, 3rd.
    1479: MVP "Блукач (3.32)", best red "Блукач (2.17)", best black "Марі (1.40)", most killed "Блукач (5)". No sheriff/don nominations. Names are nicknames (not ids) and rendered per site language (ru "Скиталец" vs ua "Блукач" for the same player [47]) -> match by [reg-number] prefix in the table or by nick of the profile in the same lang.
  * Tables `<h3>Финальные игры</h3>` and `<h3>Квалификационные игры</h3>`: rows `<td>place</td><td>[reg№] Nick</td><td>Σ</td>...`. Final place = place in Финальные table if present, else Квалификационные. Seezov row 1479: `<td>26</td><td>[1] Seezov</td>`.
  * Team tournaments (1555 Meeble Cup 2021): same pane has `<h3>Командный зачёт</h3>` (rows: place, team name, Σ...) then `<h3>Личный зачёт</h3>`. Team membership: `#players` pane groups players under team headings ("Принятые команды" -> team name -> numbered players). Note tournament info said "Одиночный" even for this one - don't rely on the info "Тип турнира" field; detect by presence of "Командный зачёт".
- `#scores` (MWT points) is loaded by POST `https://fiim.world/tournaments/{id}/mwt_points` (needs session cookie + X-CSRF-TOKEN from meta csrf-token + X-Requested-With) -> JSON {success: html}: table "Псевдоним игрока | Очков" in place order (1479: #26 Seezov 2.00). Redundant with `#results`, skip.
- Per-user page `fiim.world/user/{id}/games/{tid}` (what the script fetches today) has NO standings. Profile `/user/{id}/show` (already fetched): section `<h3>Турниры, в которых участвовал этот игрок</h3>` rows `Дата награждения | Турнир (a href .../tournaments/{id}) | Место № | Баллы MWT / Призовые` -> PERSONAL place with 0 extra requests (14478 / 1479: `<span class="small_content">54</span>`, MWT 2.00). Only rated (MWT-awarded) tournaments appear; unverified whether Место № on a team tournament is personal (assumed, MWT is personal).
- Cost: 1 extra GET per tournament (1.5 MB), the tournament page is NOT currently fetched (script fetches user/{owner}/games/{id}); fiim cached per tournament, not per player, so for achievements one fetch serves all club players.
- Gaps: nominations are only MVP/red/black/most-killed top-3 and by nickname; no sheriff/don/best-X; team membership only via players tab text.

## mafgame.org (Inertia/Vue; data in `<div id="app" data-page="...">` JSON, html-unescape then json.loads)
- Results page `https://mafgame.org/tournaments/{id}/results` (component Tournaments/TournamentResults; /tournaments/{id} alone is 404, nominations/awards/teams/standings 404). One GET, ~140-160 KB. props:
  * `tournament.stats` = nominations, top-3 each, by user_id (matches `players.*.*.user_id` / user URL id): `mvp_{1,2,3}_user_id/_value`, `mv_red_*`, `mv_black_*`, `mv_sheriff_*`, `mv_don_*`, `most_killed_user_id/_value` (+ `m_v_*_p*` fields). 842: mvp_1 = user 1601 (1.25); mv_black_1 = user 3041 (Тян, 1.00). Richest nomination set of all 4 (sheriff and don incl.). Also `tournament.mvp_prize*`, `is_serie`.
  * `rating.results[stage].rows[]` = {player_id, scores.total_score,...} ordered by place (672: Тян 5th of 30 = history.place 5). player_id -> `players[stage][player_id].user_id`.
  * Team tournaments (`tournament.teams==1`, `team_size`=3, e.g. 672): `rating.team_results` = dict keyed by PLACE ("1".."10") -> {team_id,total_score,...}; `rating.teams[team_id]` {name, status}; `players[stage][player_id].team_id` gives membership. 672: Тян team 433 "Три сапога пара" -> team place 8 while personal place 5.
- User page `/user/{id}/view` (already fetched for the list) `history[]`: {id,name,start_date,games,wins,points,place,series_participation,prize}. `place` = PERSONAL place (672: 5 = rank in rows, not team 8). null for series legs (842 place null) and unfinished/unrated ones. `prize` null in sample (unknown when filled).
- Cost: 0 extra for personal place (profile); results page per tournament: the script already fetches `/game_results` and `/participants`, so +1 GET (`/results`) for nominations + team place.
- Gaps: series legs have no place; no per-tournament "best X" if stats absent (stats null before closing, check `status: closed`).

## imafia.org
- Tournament page `https://imafia.org/tournament/{id}` (already fetched). Tabs ids: tournament-info/results/tables/participants/appeals/referees/points.
- Nominations table (tab tournament-tables) `<th>Номінація</th><th>Гравці</th>`, each `<tr><td>NAME</td><td><a href="/u/ID">Nick</a> (val) <a ...>...(val)</td></tr>`: top-3, DESCENDING by value, so winner = FIRST link (1760: MVP Sakura 5.6, Темний 5.5, Jokеr 4.5). Nomination names: MVP, Кращий "Мирний", Кращий "Шериф", Кращий "Мафія", Кращий "Дон", Кращий гравець команди Місто, Кращий гравець команди Мафія, Найвбиваніший гравець (Місто/Мафія = side, NOT a tournament team). Same in team tournament 1398. Ties possible (e.g. 0.8/0.8).
- Personal standings: table after nominations, `ОСОБИСТИЙ ЗАЛІК` (team tourn.) rows `# | Гравець | Б ...`; in 1760 plain `# Гравець` table (1: Аглая). Profile `/u/{id}` tournaments table already has `Місце` (PERSONAL: Leo in 1398 = 1, team place of Leo's team = 2) -> no page fetch needed for personal place.
- Team tournaments (Тип турніра: Командний; filter `https://imafia.org/tournaments?f[date]=old&f[type]=2`, e.g. 1398): `<div class="title_small">КОМАНДНИЙ ЗАЛІК</div><table id="table_results_final">` rows `<td>place</td><td><div>Team name</div><a href="/u/ID" class="player_link"><span class="player_link_name">Nick</span></a>...</td>`: place + team name + member user ids => team place for a player by matching `/u/ID`. Profile type icon for team tournament = `groups` (Серійний = `schema`, "Серія" = `person_outline`; single-person icon not seen).
- Cost: 0 extra (tournament page already fetched by the script; profile has personal place).
- Gap: nominations only top-3; no explicit "team" column in individual table; `Final points` tab (tournament-points) gives points per player (not needed).
