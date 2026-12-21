import type { GameEntry } from '../types';

export interface Leader { slug: string; name: string; n: number; of?: number }
export interface YearStats {
  year: number; games: number; evenings: number; players: number; newPlayers: number; cityWins: number; mafiaWins: number;
  busiestEvening?: { date: string; players: number }; topMonth?: { month: number; evenings: number };
  topHost?: { name: string; n: number }; topPair?: { a: Leader; b: Leader; n: number };
  mostGames?: Leader; mostRedWins?: Leader; mostBlackWins?: Leader; bestWinRate?: Leader;
  longestStreak?: Leader; mostFirstKilled?: Leader; mostFouls?: Leader;
}

type Day = { date: string | null; games: GameEntry[] };
const isBlack = (role: string) => role === 'mafia' || role === 'don';
export const WIN_RATE_MIN = 50;

class Tally {
  m = new Map<string, Leader>();
  add(slug: string, name: string, by = 1, of = 0) {
    const l = this.m.get(slug) ?? { slug, name, n: 0, of: 0 };
    l.n += by; l.of! += of; this.m.set(slug, l);
    return l;
  }
  // Ties: the first one met (oldest game first) keeps the title.
  top(score: (l: Leader) => number = (l) => l.n): Leader | undefined {
    let best: Leader | undefined;
    for (const l of this.m.values()) if (score(l) > 0 && (!best || score(l) > score(best))) best = l;
    return best && { slug: best.slug, name: best.name, n: best.n, ...(best.of ? { of: best.of } : {}) };
  }
}
const topOf = <K>(m: Map<K, number>) => [...m].reduce<[K, number] | undefined>((a, b) => (!a || b[1] > a[1] ? b : a), undefined);
const bump = <K>(m: Map<K, number>, k: K) => m.set(k, (m.get(k) ?? 0) + 1);

/** The club's calendar year in numbers: dated games of that year, unrated ones in the counts but not in wins. */
export function yearInReview(days: Day[], year: number): YearStats {
  const dated = days.filter((d): d is Day & { date: string } => !!d.date).sort((a, b) => a.date.localeCompare(b.date));
  const before = new Set<string>();
  for (const d of dated) if (d.date < `${year}-`) for (const g of d.games) for (const s of g.seats) { const id = s.slug ?? s.key ?? s.player; if (id) before.add(id); }
  const inYear = dated.filter((d) => d.date.startsWith(`${year}-`));
  const games = inYear.flatMap((d) => d.games);

  const players = new Set<string>();
  const played = new Tally(), red = new Tally(), black = new Tally(), rate = new Tally(), killed = new Tally(), fouls = new Tally(), streak = new Tally();
  const run = new Map<string, number>();
  const hosts = new Map<string, number>(), months = new Map<number, number>(), pairs = new Map<string, number>();
  const names = new Map<string, string>();
  for (const d of inYear) {
    bump(months, Number(d.date.slice(5, 7)));
    for (const g of d.games) {
      if (g.host) bump(hosts, g.host);
      const known = g.seats.filter((s) => s.slug);
      for (const s of g.seats) { const id = s.slug ?? s.key ?? s.player; if (id) players.add(id); }
      for (const s of known) {
        const slug = s.slug!, name = s.player ?? slug;
        names.set(slug, name);
        played.add(slug, name);
        if (s.fouls) fouls.add(slug, name, s.fouls);
        if (g.firstKilled === s.n) killed.add(slug, name);
        if (g.result === 'unrated') continue;
        rate.add(slug, name, s.won ? 1 : 0, 1);
        if (s.won) (isBlack(s.role) ? black : red).add(slug, name);
        const cur = s.won ? (run.get(slug) ?? 0) + 1 : 0;
        run.set(slug, cur);
        if (cur > (streak.m.get(slug)?.n ?? 0)) streak.m.set(slug, { slug, name, n: cur });
      }
      const ids = known.map((s) => s.slug!).sort();
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) bump(pairs, `${ids[i]}|${ids[j]}`);
    }
  }
  // By distinct players, not games: a day's games carry no reliable table number, so two tables look like one long evening.
  const dayPlayers = new Map<string, Set<string>>();
  for (const d of inYear) {
    const set = dayPlayers.get(d.date) ?? new Set<string>();
    for (const g of d.games) for (const s of g.seats) { const id = s.slug ?? s.key ?? s.player; if (id) set.add(id); }
    dayPlayers.set(d.date, set);
  }
  const evening = [...dayPlayers].reduce<{ date: string; players: number } | undefined>((a, [date, set]) => (!a || set.size > a.players ? { date, players: set.size } : a), undefined);
  const month = topOf(months), host = topOf(hosts), pair = topOf(pairs);
  const who = (slug: string): Leader => ({ slug, name: names.get(slug) ?? slug, n: 0 });
  return {
    year, games: games.length, evenings: inYear.length && new Set(inYear.map((d) => d.date)).size, players: players.size,
    newPlayers: [...players].filter((p) => !before.has(p)).length,
    cityWins: games.filter((g) => g.result === 'city').length, mafiaWins: games.filter((g) => g.result === 'mafia').length,
    busiestEvening: evening, topMonth: month && { month: month[0], evenings: month[1] },
    topHost: host && { name: host[0], n: host[1] },
    topPair: pair && { a: who(pair[0].split('|')[0]), b: who(pair[0].split('|')[1]), n: pair[1] },
    mostGames: played.top(), mostRedWins: red.top(), mostBlackWins: black.top(),
    bestWinRate: rate.top((l) => (l.of! >= WIN_RATE_MIN ? l.n / l.of! : 0)),
    longestStreak: streak.top(), mostFirstKilled: killed.top(), mostFouls: fouls.top(),
  };
}
