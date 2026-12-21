// Parsers for federation tournament results (podium + nomination winners). Pure: text/JSON in, FedResults out.
import type { FedPerson, FedResults } from '../../src/lib/federations/games.ts';
import { addDays, day, parseEgInfo, parseImafiaTournament } from './games-parse.ts';
import { normNick, nickVariants } from '../../src/lib/federations/core.ts';
import { inertiaProps, text } from './parse.ts';

const person = (id: unknown, nick: unknown): FedPerson => ({ id: String(id), nick: String(nick).trim() });

const EG_NOMINATIONS = [
  ['is_mvp', 'MVP'], ['is_best_red', 'Кращий червоний'], ['is_best_mafia', 'Краща мафія'], ['is_best_killed', 'Кращий вбитий'],
] as const;

// emotion.games — the json_info the games fetch already loads carries every participant's places and nomination flags.
export function parseEgResults(j: any): FedResults {
  const info = parseEgInfo(j);
  const ps: any[] = j.participants ?? [];
  const byPlace = (key: 'place' | 'team_place') => ps.filter((p) => p[key] >= 1 && p[key] <= 3).sort((a, b) => a[key] - b[key]);
  const teams = new Map<number, { place: number; name: string; members: FedPerson[] }>();
  // A solo tournament may still carry team fields (team_size 1); pairs tournaments (type_id 3) may say team_size 0.
  const size = Number(j.info?.team_size) || 0;
  if (size > 1 || (size === 0 && Number(j.info?.type_id) === 3)) for (const p of byPlace('team_place')) {
    const t = teams.get(p.team_id) ?? { place: p.team_place, name: String(p.team_name).trim(), members: [] as FedPerson[] };
    t.members.push(person(p.id, p.nickname));
    teams.set(p.team_id, t);
  }
  return {
    fed: 'eg', tournamentId: info.tournamentId, name: info.name, date: info.dateTo,
    personal: byPlace('place').map((p) => ({ ...person(p.id, p.nickname), place: p.place })),
    teams: [...teams.values()],
    nominations: EG_NOMINATIONS.flatMap(([flag, title]) => ps.filter((p) => p[flag]).map((p) => ({ ...person(p.id, p.nickname), title }))),
    // rank = category, 0 for unrated; type_id 2 = series stage or semifinal, 4 = its final.
    rated: Number(j.info?.rank) > 0, stage: Number(j.info?.type_id) === 2,
  };
}

// imafia.org nomination cells are top-3 by value, descending, so the winner is the first link (ties included).
const IMAFIA_TITLES: Record<string, string> = {
  'MVP': 'MVP', 'Кращий "Мирний"': 'Кращий мирний', 'Кращий "Шериф"': 'Кращий шериф', 'Кращий "Мафія"': 'Краща мафія',
  'Кращий "Дон"': 'Кращий дон', 'Кращий гравець команди Місто': 'Кращий гравець команди Місто',
  'Кращий гравець команди Мафія': 'Кращий гравець команди Мафія', 'Найвбиваніший гравець': 'Найвбиваніший гравець',
};

const rows = (html: string) => html.split('<tr>').slice(1);
const link = (s: string) => /<a href="\/u\/(\d+)"[^>]*>([\s\S]*?)<\/a>/.exec(s);
const placeOf = (row: string) => Number(/<td>(\d+)<\/td>/.exec(row)?.[1]);

export function parseImafiaResults(html: string, id: string): FedResults {
  const t = parseImafiaTournament(html, id);
  const noms = /<th[^>]*>Номінація<\/th>[\s\S]*?<\/table>/.exec(html)?.[0] ?? '';
  const nominations = rows(noms).flatMap((r) => {
    const cells = r.split('<td>');
    const title = IMAFIA_TITLES[text(cells[1] ?? '')];
    const a = link(cells[2] ?? '');
    return title && a ? [{ ...person(a[1], text(a[2])), title }] : [];
  });
  // #table_results_final is the team standing of a team tournament, but «Фінал» (the final table) of a single one,
  // which then outranks #table_results («Відбір»). A series page repeats id="table_results" after the standings,
  // so the first match is the right one.
  const final = /id="table_results_final">[\s\S]*?<\/table>/.exec(html)?.[0] ?? '';
  const isTeam = /<td>Тип турніра<\/td>\s*<td>Командний<\/td>/.test(html);
  const ranked = !isTeam && final ? final : /id="table_results">[\s\S]*?<\/table>/.exec(html)?.[0] ?? '';
  const personal = rows(ranked).flatMap((r) => {
    const place = placeOf(r);
    const a = link(r);
    return place >= 1 && place <= 3 && a ? [{ ...person(a[1], text(a[2])), place }] : [];
  });
  const teams = rows(isTeam ? final : '').flatMap((r) => {
    const place = placeOf(r);
    const name = text(/<div>([\s\S]*?)<\/div>/.exec(r)?.[1] ?? '');
    const members = [...r.matchAll(/<a href="\/u\/(\d+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => person(m[1], text(m[2])));
    return place >= 1 && place <= 3 ? [{ place, name, members }] : [];
  });
  // A stage («Серія») has no «Рівень» row; its «Головний турнір» row shows the parent's level image instead.
  const rated = /levels\/level_\d/.test(html);
  const stage = /<td>Тип турніра<\/td>\s*<td>Серія<\/td>/.test(html);
  return { fed: 'imafia', tournamentId: id, name: t.name, date: t.dateTo, personal, teams, nominations, rated, stage };
}

// fiim.world — HTML. The page serves Russian or Ukrainian (stat labels, headings), so every label is matched in both.
const FIIM_STATS: [RegExp, string][] = [
  [/красн|червон/i, 'Кращий червоний'], [/чёрн|черн|чорн/i, 'Кращий чорний'], [/убива|вбива/i, 'Найвбиваніший'], [/игрок|гравець/i, 'MVP'],
];
// «[27] Малина» (reg number, as in the players pane); pages before 2020 print «23 Malina», pairs «23A Fate»: codes.
const FIIM_REG = /^\s*\[?(\d+[A-ZА-Я]?)\]?\s+(?=\S)/;
const fiimNick = (cell: string) => text(cell).replace(FIIM_REG, '');
const fiimPane = (html: string, id: string) => {
  const tag = new RegExp(`<div[^>]*\\bid="${id}"[^>]*>`).exec(html);
  if (!tag) return '';
  const rest = html.slice(tag.index + tag[0].length);
  const end = rest.search(/<div[^>]*class="tab-pane/);
  return end < 0 ? rest : rest.slice(0, end);
};
const fiimTable = (pane: string, heading: RegExp) => {
  // Old pages put the table under an <h1>.
  const sec = pane.split(/<h[1-6][^>]*>/).find((x) => heading.test(x.slice(0, x.indexOf('</h'))));
  if (sec === undefined) return undefined;
  return rows(sec?.split('</table>')[0] ?? '').flatMap((r) => {
    const cells = r.split('<td>').slice(1);
    const place = parseInt(cells[0] ?? '', 10);
    return place >= 1 && place <= 3 ? [{ place, name: fiimNick(cells[1] ?? ''), reg: /^\s*\[(\d+)\]/.exec(text(cells[1] ?? ''))?.[1] }] : [];
  });
};

export function parseFiimResults(html: string, id: string): FedResults {
  const start = /fa-calendar"><\/i>\s*(\d{4}-\d{2}-\d{2})/.exec(html)?.[1] ?? '';
  const days = Math.max(1, Number(/(?:Длительность|Тривалість)[^<]*<\/div>\s*<div[^>]*>\s*<span class="small_content">\s*(\d+)/.exec(html)?.[1]) || 1);
  const results = fiimPane(html, 'results');
  const nominations = results.split('tournament-stats-row').slice(1).flatMap((row) => {
    const label = text(/tournament-stats-label">([\s\S]*?)<\/span>/.exec(row)?.[1] ?? '');
    const win = /most-valuable-1">([\s\S]*?)<\/span>/.exec(row)?.[1];
    const title = FIIM_STATS.find(([re]) => re.test(label))?.[1];
    return title && win ? [{ nick: text(win).replace(/\s*\([^()]*\)$/, ''), title }] : [];
  });
  const personal = [/Финальн|Фінальн/, /Личн|Особист/, /Квалиф|Кваліф/, /Результаты турнира|Результати турніру|Итоговый рейтинг|Підсумковий рейтинг/].map((h) => fiimTable(results, h)).find((t) => t !== undefined) ?? [];
  // Nicks differ by page language, so ids (from the #players links, in reg-number order) are what the build can match on.
  const members = new Map<string, FedPerson[]>();
  // Pane numbers are reg numbers on a single tournament but list positions on a team one (Velvet cup 2021: Belial is
  // «15.» there and «[18]» in the tables), so a reg hit counts only when the nick agrees.
  const byReg = new Map<string, FedPerson>();
  const same = (a: string, b: string) => normNick(a) === normNick(b);
  const roster: FedPerson[] = [];
  const playersPane = fiimPane(html, 'players');
  for (const chunk of playersPane.split('<h6>').slice(1)) {
    const list = chunk.split('with-top-border').slice(1).flatMap((r) => {
      const m = /(\d+)\.\s*<a href="[^"]*\/user\/(\d+)\/show">([\s\S]*?)<\/a>/.exec(r);
      return m ? [{ reg: m[1], p: person(m[2], text(m[3])) }] : [];
    });
    for (const { reg, p } of list) { byReg.set(reg, p); roster.push(p); }
    members.set(text(chunk.slice(0, chunk.indexOf('</h6>'))), list.map((x) => x.p));
  }
  const byNick = (nick: string): FedPerson => {
    // The 1555 stats block prints «Феномен.» where the players pane has «Феномен».
    const keys = new Set(nickVariants(nick.replace(/\.$/, '')).map(normNick));
    return roster.find((r) => nickVariants(r.nick).some((v) => keys.has(normNick(v)))) ?? { nick };
  };
  return {
    fed: 'fiim', tournamentId: id, name: text(/<h1>[^<]*?\s-\s([\s\S]*?)<\/h1>/.exec(html)?.[1] ?? ''),
    date: start && addDays(start, days - 1),
    personal: personal.map(({ place, name, reg }) => {
      const hit = reg ? byReg.get(reg) : undefined;
      return { ...(hit && same(hit.nick, name) ? hit : byNick(name)), place };
    }),
    teams: (fiimTable(results, /Командн/) ?? []).map(({ place, name }) => ({ place, name, members: members.get(name) ?? [] })),
    nominations: nominations.map((n) => ({ ...byNick(n.nick), title: n.title })),
    // Категория = stars, none for unrated. A series («Серийный») is one page with the final's table first, so no stage.
    rated: /(?:Категория|Категорія)<\/div>\s*<div[^>]*>\s*<span class="small_content">[^<]*<i class="icon-star/.test(html),
    stage: false,
  };
}

export const parseFiimProfileNick = (html: string): string =>
  text(/(?:Профиль игрока|Профіль гравця) - ([^"<]*)/.exec(html)?.[1] ?? '');

// mafgame.org — nominations come from tournament.stats, which is null until the tournament is closed.
const MAFGAME_NOMS = [
  ['m_v_p1', 'MVP'], ['m_v_r_p1', 'Кращий червоний'], ['m_v_b_p1', 'Кращий чорний'],
  ['m_v_s_p1', 'Кращий шериф'], ['m_v_d_p1', 'Кращий дон'], ['most_killed', 'Найвбиваніший'],
] as const;

export function parseMafgameResults(html: string, id: string): FedResults {
  let p: any;
  try { p = inertiaProps(html); } catch { p = {}; }
  const t = p.tournament ?? {};
  // stats stay null until the tournament is closed; rows exist earlier, so they do not mean a final standing.
  const closed = !!t.stats;
  const nominations = MAFGAME_NOMS.flatMap(([key, title]) => {
    const u = t.stats?.[key];
    return u?.id ? [{ ...person(u.id, u.nickname), title }] : [];
  });
  // The last stage with rows is the final standing; rows are in place order.
  const stage = Object.keys(closed ? p.rating?.results ?? {} : {}).filter((k) => p.rating.results[k].rows?.length).pop() ?? '';
  const pl: Record<string, any> = p.players?.[stage] ?? {};
  const personal = (p.rating?.results?.[stage]?.rows ?? []).slice(0, 3).flatMap((r: any, i: number) => {
    const u = pl[r.player_id];
    return u?.user_id ? [{ ...person(u.user_id, u.nickname), place: i + 1 }] : [];
  });
  // team_results is [] (not {}) when the tournament has no teams.
  const teams = Object.entries<any>(closed ? p.rating?.team_results ?? {} : {}).flatMap(([place, tr]) => {
    if (!(Number(place) >= 1 && Number(place) <= 3)) return [];
    const members = Object.values<any>(pl).filter((u) => u.team_id === tr.team_id && u.user_id && !u.replacement).map((u) => person(u.user_id, u.nickname));
    return [{ place: Number(place), name: String(p.rating.teams?.[tr.team_id]?.name ?? '').trim(), members }];
  }).sort((a, b) => a.place - b.place);
  const dateFrom = day(t.start_date);
  return {
    fed: 'mafgame', tournamentId: id, name: String(t.name ?? '').trim(),
    date: dateFrom && addDays(dateFrom, Math.max(1, Number(t.days) || 1) - 1), personal, teams, nominations,
    // shortcut: 0 stars = unrated is inferred (minicups, global 0); the site does not say it.
    rated: Number(t.no_of_stars) > 0, stage: t.parent_tournament_id != null,
  };
}
