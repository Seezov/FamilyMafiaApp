import { sortedIndices } from './sort';
import type { SiteTable } from './types';

/** The row DataTable shows first; the rank is a separate column, so cell 0 is always the name. */
export function topRow(table: SiteTable | undefined): { name: string; value: string } | undefined {
  if (!table?.rows.length) return undefined;
  const col = table.sortColumn;
  const i = col === undefined ? 0 : sortedIndices(table.rows, col, table.desc ? 'desc' : 'asc')[0];
  const row = table.rows[i];
  return { name: row[0].t, value: row[col ?? 0].t };
}

export function mostSeasons(
  players: { slug: string; name: string; timeline: { games: number }[] }[],
): { name: string; seasons: number } | undefined {
  let best: { name: string; seasons: number } | undefined;
  for (const p of players) {
    const seasons = p.timeline.filter((s) => s.games > 0).length;
    if (seasons > (best?.seasons ?? 0)) best = { name: p.name, seasons };
  }
  return best;
}

export function playersIn(seasonId: number, timelines: { seasonId: number; games: number }[][]): number {
  return timelines.filter((t) => t.some((s) => s.seasonId === seasonId && s.games > 0)).length;
}
