// Parsers for federation tournament results (podium + nomination winners). Pure: text/JSON in, FedResults out.
import type { FedPerson, FedResults } from '../../src/lib/federations/games.ts';
import { parseEgInfo, parseImafiaTournament } from './games-parse.ts';
import { text } from './parse.ts';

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
  // A solo tournament may still carry team fields.
  if (Number(j.info?.team_size) > 1) for (const p of byPlace('team_place')) {
    const t = teams.get(p.team_id) ?? { place: p.team_place, name: String(p.team_name).trim(), members: [] as FedPerson[] };
    t.members.push(person(p.id, p.nickname));
    teams.set(p.team_id, t);
  }
  return {
    fed: 'eg', tournamentId: info.tournamentId, name: info.name, date: info.dateTo,
    personal: byPlace('place').map((p) => ({ ...person(p.id, p.nickname), place: p.place })),
    teams: [...teams.values()],
    nominations: EG_NOMINATIONS.flatMap(([flag, title]) => ps.filter((p) => p[flag]).map((p) => ({ ...person(p.id, p.nickname), title }))),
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
  // A series page repeats id="table_results" for its rating table after the standings, so the first match is the right one.
  const personal = rows(/id="table_results">[\s\S]*?<\/table>/.exec(html)?.[0] ?? '').flatMap((r) => {
    const place = placeOf(r);
    const a = link(r);
    return place >= 1 && place <= 3 && a ? [{ ...person(a[1], text(a[2])), place }] : [];
  });
  const teams = rows(/id="table_results_final">[\s\S]*?<\/table>/.exec(html)?.[0] ?? '').flatMap((r) => {
    const place = placeOf(r);
    const name = text(/<div>([\s\S]*?)<\/div>/.exec(r)?.[1] ?? '');
    const members = [...r.matchAll(/<a href="\/u\/(\d+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => person(m[1], text(m[2])));
    return place >= 1 && place <= 3 ? [{ place, name, members }] : [];
  });
  return { fed: 'imafia', tournamentId: id, name: t.name, date: t.dateTo, personal, teams, nominations };
}
