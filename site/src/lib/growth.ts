// Club growth for /growth/: who came for the first time, and who stayed.
// A series or tournament brings guests who play one weekend and leave, so "stayed" needs a return
// at least STAY_GAP days after the first visit; weekday alone says nothing (weekends are club nights too).

export const STAY_GAP = 7; // days after the first visit that count as "came back"
export const STAY_DAYS = 3; // game days in total, the first included
export const TRYING_DAYS = 30; // newer than this (to the last game day) and not stayed yet = still trying
export const SPIKE_MIN = 3; // one-off newcomers on one day that mark it as an event
export const ACTIVE_DAYS = 3; // game days in a season to count as an active member

export type Status = 'stayed' | 'trying' | 'left';
export interface SeasonDays { id: number; title: string; days: { date: string | null; players: { slug: string; games: number }[] }[] }
export interface Newcomer { slug: string; season: number; first: string; last: string; days: number; games: number; status: Status;
  oneOff: boolean; back30: boolean; back90: boolean }
export interface SeasonGrowth { id: number; title: string; newcomers: number; stayed: number; trying: number; left: number;
  back30: number; back90: number; active: number; joinedActive: number; leftActive: number }
/** A player who became active this season (joined) or was active last season and is not now (gone). */
export interface Move { slug: string; season: number; kind: 'joined' | 'gone'; days: number; prevDays: number; games: number; first: string; last: string }
/** Newcomers of one season (or the starting members) and how many of them were active k seasons later; after[0] = their own season. */
export interface Cohort { id: number; title: string; base: boolean; size: number; after: number[] }
export interface Spike { date: string; season: number; newcomers: number; oneOff: number }

const DAY = 86_400_000;
const diff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/** Seasons in id order. Players of the first season with games are the club's starting members, not newcomers. */
export function growth(seasons: SeasonDays[]) {
  const dates = new Map<string, Set<string>>();
  const games = new Map<string, number>();
  const seasonOf = new Map<string, number>(); // date → season
  const start = seasons.find((s) => s.days.some((d) => d.players.length));
  const base = new Set(start?.days.flatMap((d) => d.players.map((p) => p.slug)));
  for (const s of seasons) {
    for (const d of s.days) {
      if (d.date) seasonOf.set(d.date, s.id);
      for (const p of d.players) {
        games.set(p.slug, (games.get(p.slug) ?? 0) + p.games);
        if (d.date) (dates.get(p.slug) ?? dates.set(p.slug, new Set()).get(p.slug)!).add(d.date);
      }
    }
  }
  const lastDay = [...seasonOf.keys()].sort().at(-1) ?? '';

  const newcomers: Newcomer[] = [];
  for (const [slug, set] of dates) {
    if (base.has(slug)) continue;
    const ds = [...set].sort();
    const first = ds[0];
    const gaps = ds.map((d) => diff(first, d));
    // The first visit is the run of consecutive days it starts (a weekend, a series); a return starts after it.
    let end = 0;
    while (end + 1 < ds.length && diff(ds[end], ds[end + 1]) <= 1) end++;
    const back = gaps[end + 1];
    const stayed = ds.length >= STAY_DAYS && gaps.some((g) => g >= STAY_GAP);
    const status: Status = stayed ? 'stayed' : diff(first, lastDay) < TRYING_DAYS ? 'trying' : 'left';
    newcomers.push({
      slug, season: seasonOf.get(first)!, first, last: ds.at(-1)!, days: ds.length, games: games.get(slug) ?? 0, status,
      oneOff: back === undefined, back30: back !== undefined && back <= 30, back90: back !== undefined && back <= 90,
    });
  }
  newcomers.sort((a, b) => b.first.localeCompare(a.first) || b.games - a.games);

  const dayCount = (s: SeasonDays) => {
    const n = new Map<string, number>();
    for (const d of s.days) for (const p of d.players) n.set(p.slug, (n.get(p.slug) ?? 0) + 1);
    return n;
  };
  const span = (slug: string) => { const ds = [...(dates.get(slug) ?? [])].sort(); return { first: ds[0] ?? '', last: ds.at(-1) ?? '', games: games.get(slug) ?? 0 }; };
  const moves: Move[] = [];
  let prevDays = new Map<string, number>();
  let prev = new Set<string>();
  const bySeason: SeasonGrowth[] = seasons.map((s) => {
    const days = dayCount(s);
    const now = new Set([...days].filter(([, c]) => c >= ACTIVE_DAYS).map(([k]) => k));
    const joined = [...now].filter((k) => !prev.has(k)), gone = [...prev].filter((k) => !now.has(k));
    // The first season with games has no previous one: everyone in it would read as "joined".
    if (s !== start) {
      for (const k of joined) moves.push({ slug: k, season: s.id, kind: 'joined', days: days.get(k)!, prevDays: prevDays.get(k) ?? 0, ...span(k) });
      for (const k of gone) moves.push({ slug: k, season: s.id, kind: 'gone', days: days.get(k) ?? 0, prevDays: prevDays.get(k)!, ...span(k) });
    }
    const mine = newcomers.filter((n) => n.season === s.id);
    const count = (f: (n: Newcomer) => boolean) => mine.filter(f).length;
    const row = {
      id: s.id, title: s.title, newcomers: mine.length,
      stayed: count((n) => n.status === 'stayed'), trying: count((n) => n.status === 'trying'), left: count((n) => n.status === 'left'),
      back30: count((n) => n.back30), back90: count((n) => n.back90),
      active: now.size, joinedActive: joined.length, leftActive: gone.length,
    };
    prev = now;
    prevDays = days;
    return row;
  });

  const perDay = new Map<string, Newcomer[]>();
  for (const n of newcomers) (perDay.get(n.first) ?? perDay.set(n.first, []).get(n.first)!).push(n);
  const spikes: Spike[] = [...perDay].map(([date, ns]) => ({
    date, season: seasonOf.get(date)!, newcomers: ns.length, oneOff: ns.filter((n) => n.oneOff && n.status === 'left').length,
  })).filter((s) => s.oneOff >= SPIKE_MIN).sort((a, b) => b.date.localeCompare(a.date));

  // Cohorts: who is still active (ACTIVE_DAYS+ game days) 0, 1, 2… seasons after the season they came in.
  const activeIn = seasons.map((x) => new Set([...dayCount(x)].filter(([, c]) => c >= ACTIVE_DAYS).map(([k]) => k)));
  const cohorts: Cohort[] = seasons.flatMap((x, i) => {
    const members = x === start ? [...base] : newcomers.filter((n) => n.season === x.id).map((n) => n.slug);
    if (!members.length) return [];
    return [{ id: x.id, title: x.title, base: x === start, size: members.length,
      after: activeIn.slice(i).map((set) => members.filter((m) => set.has(m)).length) }];
  });

  return { newcomers, moves, bySeason, cohorts, spikes, lastDay };
}
