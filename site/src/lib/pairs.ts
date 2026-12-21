// /pairs/: how many games two players sat at the same table. One game = the list of its players' slugs (guests left out).

export interface Pairs {
  /** Most-played pairs, most first: [slugA, slugB, games]. */
  top: [string, string, number][];
  /** Each player's games and partners, most first: slug → [games, [[partner, games together], …]]. */
  by: Record<string, [number, [string, number][]]>;
}

export function pairs(games: string[][], topN: number, partnersN: number): Pairs {
  const together = new Map<string, Map<string, number>>();
  const played = new Map<string, number>();
  for (const g of games) {
    const ps = [...new Set(g)];
    for (const a of ps) {
      played.set(a, (played.get(a) ?? 0) + 1);
      const m = together.get(a) ?? new Map<string, number>();
      for (const b of ps) if (b !== a) m.set(b, (m.get(b) ?? 0) + 1);
      together.set(a, m);
    }
  }
  const byCount = (x: [string, number], y: [string, number]) => y[1] - x[1] || x[0].localeCompare(y[0]);
  const top: [string, string, number][] = [];
  const by: Pairs['by'] = {};
  for (const [a, m] of together) {
    const list = [...m].sort(byCount);
    by[a] = [played.get(a)!, list.slice(0, partnersN)];
    for (const [b, n] of list) if (a < b) top.push([a, b, n]);
  }
  top.sort((x, y) => y[2] - x[2] || x[0].localeCompare(y[0]) || x[1].localeCompare(y[1]));
  return { top: top.slice(0, topN), by };
}
