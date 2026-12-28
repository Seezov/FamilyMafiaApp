// Marathon / series standings for /marathons/: the games of one evening labelled «Марафон · гра N» (or «Серія · гра N» / «Мінікап · гра N»,
// set on /host/ from the seating) summed per player. No nominations: the sum of each seat's «Разом» (win point, Доп,
// ОП, protocol, minus penalties), ties broken by Доп (+ АД), then wins, then fewer games.
import type { GamesData } from './types';

/** add: Доп + АД; bm: ОП / ЛХ; pr: protocol bonus; minus: Штраф + protocol penalty (≤ 0); firstKilled: killed first night;
 * ci: СІ as in the season rating (season 30+), from this event's games only — not part of total. */
export interface Standing { key: string; name: string; slug?: string; games: number; wins: number; total: number;
  add: number; bm: number; pr: number; minus: number; firstKilled: number; ci: number }
/** A podium entry: one player, or the players who shared one seat through substitutions (their points summed). */
export interface Prize { players: { name: string; slug?: string }[]; total: number; add: number; wins: number }
/** seats: every entry in order (shared seats merged); prizes: its top 3. */
export interface Marathon { season: number; date: string; kind: string; games: number; autoLabel: string; standings: Standing[]; seats: Prize[]; prizes: Prize[] }

/** Places for the annual rating: players who shared a seat get that seat's place. */
export const annualResults = (m: Marathon) => m.seats.flatMap((p, i) => p.players.map((x) => ({ player: x.name, place: i + 1 })));

const LABEL = /^(Марафон|Серія|Мінікап) · гра \d+$/;
const r2 = (v: number) => Math.round(v * 100) / 100;

export function marathons(seasons: GamesData[]): Marathon[] {
  const out: Marathon[] = [];
  for (const data of seasons) {
    const names = new Map(data.players.map((p) => [p.key, p.name]));
    for (const day of data.days) {
      if (!day.date) continue;
      const byKind = new Map<string, typeof day.games>();
      for (const g of day.games) {
        const m = g.label?.trim().match(LABEL);
        if (m) byKind.set(m[1], [...(byKind.get(m[1]) ?? []), g]);
      }
      for (const [kind, games] of byKind) {
        const rows = new Map<string, Standing>();
        const ci = new Map<string, { red: number[]; fkLost: number[] }>();
        const played = new Map<string, Set<number>>();
        for (const [gi, g] of games.entries()) {
          for (const s of g.seats) {
            if (!s.key || !s.slug) continue; // guests
            const r = rows.get(s.key) ?? { key: s.key, name: names.get(s.key) ?? s.player ?? s.key, slug: s.slug, games: 0, wins: 0, total: 0,
              add: 0, bm: 0, pr: 0, minus: 0, firstKilled: 0, ci: 0 };
            r.games++;
            if (s.won) r.wins++;
            r.total = r2(r.total + (s.total ?? 0));
            r.add = r2(r.add + (s.add ?? 0) + (s.ad ?? 0));
            r.bm = r2(r.bm + (s.bm ?? 0));
            r.pr = r2(r.pr + (s.prAdd ?? 0));
            r.minus = r2(r.minus + (s.pen ?? 0) + (s.prPen ?? 0)); // stored negative, as summed into «Разом»
            const fk = g.firstKilled === s.n;
            if (fk) r.firstKilled++;
            // СІ inputs (rating_formulas.dart): Доп + ПрДод + Штраф + ПрШтраф; ОП and АД are left out.
            const p = (s.add ?? 0) + (s.prAdd ?? 0) + (s.pen ?? 0) + (s.prPen ?? 0);
            const c = ci.get(s.key) ?? { red: [], fkLost: [] };
            if (!fk && (s.role === 'civilian' || s.role === 'sheriff')) c.red.push(p);
            if (fk && !s.won) c.fkLost.push(p);
            ci.set(s.key, c);
            rows.set(s.key, r);
            played.set(s.key, (played.get(s.key) ?? new Set()).add(gi));
          }
        }
        for (const [key, c] of ci) {
          const avg = c.red.length ? c.red.reduce((a, b) => a + b, 0) / c.red.length : 0;
          rows.get(key)!.ci = r2(c.fkLost.reduce((sum, v) => sum + Math.max(0, avg - Math.max(v, 0)), 0));
        }
        const standings = [...rows.values()].sort((a, b) => b.total - a.total || b.add - a.add || b.wins - a.wins || a.games - b.games
          || a.name.localeCompare(b.name, 'uk'));
        const all = seats(standings, played, games.length);
        out.push({ season: data.season, date: day.date, kind, games: games.length, autoLabel: data.autoLabel, standings,
          seats: all, prizes: all.slice(0, 3) });
      }
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** All entries, best first, where players who split one seat (no game in common, together every game) count as one. */
function seats(standings: Standing[], played: Map<string, Set<number>>, games: number): Prize[] {
  const used = new Set<string>();
  const entries: Prize[] = [];
  const partial = standings.filter((r) => r.games < games);
  for (const r of standings) {
    if (used.has(r.key)) continue;
    used.add(r.key);
    const group = [r];
    if (r.games < games) {
      const seen = new Set(played.get(r.key));
      for (const o of partial) {
        if (used.has(o.key) || seen.size === games || [...played.get(o.key)!].some((g) => seen.has(g))) continue;
        if (seen.size + o.games > games) continue;
        group.push(o);
        played.get(o.key)!.forEach((g) => seen.add(g));
      }
      if (seen.size !== games) group.splice(1); // no full seat: leave them apart
      group.slice(1).forEach((o) => used.add(o.key));
    }
    entries.push({
      players: group.map((g) => ({ name: g.name, slug: g.slug })),
      total: r2(group.reduce((a, g) => a + g.total, 0)),
      add: r2(group.reduce((a, g) => a + g.add, 0)),
      wins: group.reduce((a, g) => a + g.wins, 0),
    });
  }
  return entries.sort((a, b) => b.total - a.total || b.add - a.add || b.wins - a.wins);
}
