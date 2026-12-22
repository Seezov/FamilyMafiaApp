// «Вбили шерифа в першу ніч» (player page, /sheriff/): rated games from the season the host's comments start.
// Who shot a first-night sheriff comes from the comments («вбив шерифа», «відстріл в шера»); no such comment = static shot.
import type { GameEntry } from './types';

/** The first season whose games carry the host's comments; earlier sheets have none. */
export const SHERIFF_FROM = 19;

let site: Map<string, SheriffTally> | undefined;
/** The site's map, built once per build from `load` (games of seasons ≥ SHERIFF_FROM). */
export const siteSheriffKills = (load: () => GameEntry[]) => (site ??= sheriffKills(load()));

/** black: rated games as mafia or don; games: of those, sheriff first killed and comments recorded;
 *  mine / mate: a comment credits that shot to the player / a teammate. */
export type SheriffTally = { black: number; games: number; mine: number; mate: number };

const KILL = /вби|убил|убив|зня|застрел|відстр|отстр|стрел|стріл/i;
const SHERIFF = /(?<!без)ш[еэ]р/i; // «безшерифський» is not a sheriff
const isBlack = (role: string) => role === 'mafia' || role === 'don';

/** Black seats a comment credits with shooting the sheriff; null when the sheriff wasn't first killed or the game has no comments. */
function killers(g: GameEntry): Set<number> | null {
  if (!g.firstKilled || !g.comments?.length) return null;
  if (g.seats[g.firstKilled - 1]?.role !== 'sheriff') return null;
  return new Set(g.comments.filter((c) => KILL.test(c.text) && SHERIFF.test(c.text)).flatMap((c) => c.seats)
    .filter((n) => isBlack(g.seats[n - 1]?.role ?? '')));
}

/** Club totals: rated games, those with a first-night sheriff and comments, and those where a black seat is credited. */
export function sheriffKillTotals(games: GameEntry[]) {
  let rated = 0, counted = 0, found = 0;
  for (const g of games) {
    if (g.result === 'unrated') continue;
    rated++;
    const k = killers(g);
    if (!k) continue;
    counted++;
    if (k.size) found++;
  }
  return { rated, games: counted, found };
}

export function sheriffKills(games: GameEntry[]): Map<string, SheriffTally> {
  const out = new Map<string, SheriffTally>();
  for (const g of games) {
    if (g.result === 'unrated') continue;
    const k = killers(g);
    for (const s of g.seats) {
      if (!s.slug || !isBlack(s.role)) continue;
      const t = out.get(s.slug) ?? { black: 0, games: 0, mine: 0, mate: 0 };
      t.black++;
      if (k) {
        t.games++;
        if (k.has(s.n)) t.mine++;
        else if (k.size) t.mate++;
      }
      out.set(s.slug, t);
    }
  }
  return out;
}
