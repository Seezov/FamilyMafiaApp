// Player page, «Вбитий першим»: which dons shot this player first. Rated games only; the player was red.
import type { GameEntry } from './types';

let site: Map<string, Map<string, DonTally>> | undefined;
/** The site's map, built once per build from `load`. */
export const siteFirstKillDons = (load: () => GameEntry[]) => (site ??= firstKillDons(load()));

export type DonTally = { games: number; kills: number };

/** red player slug → don slug → games at one table (player red, that don the don) and first-night kills of the player. */
export function firstKillDons(games: GameEntry[]): Map<string, Map<string, DonTally>> {
  const out = new Map<string, Map<string, DonTally>>();
  for (const g of games) {
    if (g.result === 'unrated' || !g.firstKilled) continue;
    const don = g.seats.find((s) => s.role === 'don')?.slug;
    if (!don) continue;
    for (const s of g.seats) {
      if (!s.slug || (s.role !== 'civilian' && s.role !== 'sheriff')) continue;
      const by = out.get(s.slug) ?? new Map<string, DonTally>();
      const t = by.get(don) ?? { games: 0, kills: 0 };
      t.games++;
      if (g.firstKilled === s.n) t.kills++;
      by.set(don, t);
      out.set(s.slug, by);
    }
  }
  return out;
}

/** Dons with at least `min` such games and one kill, by kill share, then more kills. */
export const topDons = (by: Map<string, DonTally> | undefined, min: number, n: number) =>
  [...(by ?? [])].filter(([, t]) => t.games >= min && t.kills > 0)
    .sort(([, a], [, b]) => b.kills / b.games - a.kills / a.games || b.kills - a.kills).slice(0, n);
