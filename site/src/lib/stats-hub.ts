import { sortedIndices } from './sort';
import type { SiteCell, SiteTable } from './types';

const same = (a: SiteCell, b: SiteCell) => (a.s ?? a.t) === (b.s ?? b.t);

/** «A, B і C» — Ukrainian list for tied leaders. */
export const joinNames = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} і ${names[names.length - 1]}`;

/** The row DataTable shows first (all rows tied with it on the sort value); the rank is a separate column, so cell 0 is always the name. */
export function topRow(table: SiteTable | undefined):
  { name: string; link?: string; value: string; entries: { name: string; link?: string }[] } | undefined {
  if (!table?.rows.length) return undefined;
  const col = table.sortColumn;
  const order = col === undefined ? [0] : sortedIndices(table.rows, col, table.desc ? 'desc' : 'asc');
  const c = col ?? 0;
  const top = table.rows[order[0]];
  const entries = order.map((i) => table.rows[i]).filter((r) => same(r[c], top[c])).map((r) => ({ name: r[0].t, link: r[0].link }));
  return { ...entries[0], value: top[c].t, entries };
}

export function mostSeasons(
  players: { slug: string; name: string; timeline: { games: number }[] }[],
): { name: string; names: string[]; seasons: number } | undefined {
  let best: { names: string[]; seasons: number } | undefined;
  for (const p of players) {
    const seasons = p.timeline.filter((s) => s.games > 0).length;
    if (seasons > (best?.seasons ?? 0)) best = { names: [p.name], seasons };
    else if (best && seasons === best.seasons) best.names.push(p.name);
  }
  return best && { name: best.names[0], ...best };
}

export function playersIn(seasonId: number, timelines: { seasonId: number; games: number }[][]): number {
  return timelines.filter((t) => t.some((s) => s.seasonId === seasonId && s.games > 0)).length;
}
