// Player page, «Шериф першою ніччю»: rated games where the player was black and the sheriff was shot first.
// Who shot him comes from the host's comments («вбив шерифа», «відстріл в шера»); no such comment = static shot.
import type { GameEntry } from './types';

let site: Map<string, SheriffTally> | undefined;
/** The site's map, built once per build from `load`. */
export const siteSheriffKills = (load: () => GameEntry[]) => (site ??= sheriffKills(load()));

/** games: player black, sheriff first killed, comments recorded; mine / mate: a comment credits the kill to the player / a teammate. */
export type SheriffTally = { games: number; mine: number; mate: number };

const KILL = /вби|убил|убив|зня|застрел|відстр|отстр|стрел|стріл/i;
const SHERIFF = /(?<!без)ш[еэ]р/i; // «безшерифський» is not a sheriff
const isBlack = (role: string) => role === 'mafia' || role === 'don';

/** Black seats a comment credits with shooting the sheriff; null when the game doesn't count (unrated, sheriff not first, no comments). */
function killers(g: GameEntry): Set<number> | null {
  // Old seasons have no comments at all; without them a found sheriff would read as a static shot.
  if (g.result === 'unrated' || !g.firstKilled || !g.comments?.length) return null;
  if (g.seats[g.firstKilled - 1]?.role !== 'sheriff') return null;
  return new Set(g.comments.filter((c) => KILL.test(c.text) && SHERIFF.test(c.text)).flatMap((c) => c.seats)
    .filter((n) => isBlack(g.seats[n - 1]?.role ?? '')));
}

/** Club totals: counted games and those where a black seat is credited with the shot (the rest are static). */
export function sheriffKillTotals(games: GameEntry[]) {
  let counted = 0, found = 0;
  for (const g of games) {
    const k = killers(g);
    if (!k) continue;
    counted++;
    if (k.size) found++;
  }
  return { games: counted, found };
}

export function sheriffKills(games: GameEntry[]): Map<string, SheriffTally> {
  const out = new Map<string, SheriffTally>();
  for (const g of games) {
    const k = killers(g);
    if (!k) continue;
    for (const s of g.seats) {
      if (!s.slug || !isBlack(s.role)) continue;
      const t = out.get(s.slug) ?? { games: 0, mine: 0, mate: 0 };
      t.games++;
      if (k.has(s.n)) t.mine++;
      else if (k.size) t.mate++;
      out.set(s.slug, t);
    }
  }
  return out;
}
