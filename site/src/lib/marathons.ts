// Marathon / series standings for /marathons/: the games of one evening labelled «Марафон · гра N» (or «Серія · гра N»,
// set on /host/ from the seating) summed per player. No nominations: the sum of each seat's «Разом» (win point, Доп,
// ОП, protocol, minus penalties), ties broken by wins, then by fewer games.
import type { GamesData } from './types';

/** add: Доп + АД; bm: ОП / ЛХ; pr: protocol bonus; minus: Штраф + protocol penalty (≤ 0); firstKilled: killed first night;
 * ci: СІ as in the season rating (season 30+), from this event's games only — not part of total. */
export interface Standing { key: string; name: string; slug?: string; games: number; wins: number; total: number;
  add: number; bm: number; pr: number; minus: number; firstKilled: number; ci: number }
export interface Marathon { season: number; date: string; kind: string; games: number; autoLabel: string; standings: Standing[] }

const LABEL = /^(Марафон|Серія) · гра \d+$/;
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
        for (const g of games) {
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
          }
        }
        for (const [key, c] of ci) {
          const avg = c.red.length ? c.red.reduce((a, b) => a + b, 0) / c.red.length : 0;
          rows.get(key)!.ci = r2(c.fkLost.reduce((sum, v) => sum + Math.max(0, avg - Math.max(v, 0)), 0));
        }
        const standings = [...rows.values()].sort((a, b) => b.total - a.total || b.wins - a.wins || a.games - b.games
          || a.name.localeCompare(b.name, 'uk'));
        out.push({ season: data.season, date: day.date, kind, games: games.length, autoLabel: data.autoLabel, standings });
      }
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
