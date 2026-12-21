// /rivals/: the picked player ("me") against everyone they sat at a table with. Rated games only.
import type { GameEntry } from './types';

/** One game: [black won ? 1 : 0, 10 seats]; seat = player index + 1, negative when black, 0 for a guest. */
export type Packed = number[];
export type Tally = { g: number; w: number };
/** rr both red, rb me red / them black, bb both black, br me black / them red. */
export type Stat = Record<'rr' | 'rb' | 'bb' | 'br', Tally>;

const isBlack = (role: string) => role === 'mafia' || role === 'don';

export function pack(games: GameEntry[], idOf: (slug: string) => number | undefined): Packed[] {
  return games.filter((g) => g.result !== 'unrated' && g.seats.length === 10).map((g) => [g.result === 'mafia' ? 1 : 0,
    ...g.seats.map((s) => { const i = s.slug === undefined ? undefined : idOf(s.slug); return i === undefined ? 0 : (i + 1) * (isBlack(s.role) ? -1 : 1); })]);
}

export function rivalStats(games: Packed[], me: number): Map<number, Stat> {
  const out = new Map<number, Stat>();
  const id = me + 1;
  for (const [blackWon, ...seats] of games) {
    const mine = seats.find((s) => Math.abs(s) === id);
    if (mine === undefined) continue;
    const meBlack = mine < 0;
    const won = meBlack === (blackWon === 1);
    for (const s of new Set(seats)) {
      if (s === 0 || Math.abs(s) === id) continue;
      const k = Math.abs(s) - 1;
      const st = out.get(k) ?? { rr: { g: 0, w: 0 }, rb: { g: 0, w: 0 }, bb: { g: 0, w: 0 }, br: { g: 0, w: 0 } };
      const t = st[`${meBlack ? 'b' : 'r'}${s < 0 ? 'b' : 'r'}` as keyof Stat];
      t.g++;
      if (won) t.w++;
      out.set(k, st);
    }
  }
  return out;
}

const sum = (...t: Tally[]) => ({ g: t.reduce((n, x) => n + x.g, 0), w: t.reduce((n, x) => n + x.w, 0) });
/** count: value = a number of games; pct: value = a share of `t.g`, only from `min` games. */
export interface List { key: string; title: string; kind: 'count' | 'pct'; pick: (s: Stat) => Tally; loss?: boolean }
export interface Group { title: string; note?: string; lists: List[] }

export const GROUPS: Group[] = [
  { title: 'Разом за столом', lists: [
    { key: 'games', title: 'Спільні ігри', kind: 'count', pick: (s) => sum(s.rr, s.rb, s.bb, s.br) },
    { key: 'wins', title: 'Перемоги за одним столом', kind: 'count', pick: (s) => sum(s.rr, s.rb, s.bb, s.br) },
    { key: 'losses', title: 'Поразки за одним столом', kind: 'count', pick: (s) => sum(s.rr, s.rb, s.bb, s.br), loss: true },
  ] },
  { title: 'Однокольорові', note: 'в одній команді', lists: [
    { key: 'sameW', title: 'Перемоги', kind: 'count', pick: (s) => sum(s.rr, s.bb) },
    { key: 'sameL', title: 'Поразки', kind: 'count', pick: (s) => sum(s.rr, s.bb), loss: true },
  ] },
  { title: 'Різнокольорові', note: 'у різних командах', lists: [
    { key: 'diffW', title: 'Перемоги', kind: 'count', pick: (s) => sum(s.rb, s.br) },
    { key: 'diffL', title: 'Поразки', kind: 'count', pick: (s) => sum(s.rb, s.br), loss: true },
  ] },
  { title: 'Разом червоні', lists: [
    { key: 'rrW', title: '% перемог', kind: 'pct', pick: (s) => s.rr },
    { key: 'rrL', title: '% поразок', kind: 'pct', pick: (s) => s.rr, loss: true },
  ] },
  { title: 'Я червоний, суперник чорний', lists: [
    { key: 'rbW', title: '% перемог', kind: 'pct', pick: (s) => s.rb },
    { key: 'rbL', title: '% поразок', kind: 'pct', pick: (s) => s.rb, loss: true },
  ] },
  { title: 'Разом чорні', lists: [
    { key: 'bbW', title: '% перемог', kind: 'pct', pick: (s) => s.bb },
    { key: 'bbL', title: '% поразок', kind: 'pct', pick: (s) => s.bb, loss: true },
  ] },
  { title: 'Я чорний, суперник червоний', lists: [
    { key: 'brW', title: '% перемог', kind: 'pct', pick: (s) => s.br },
    { key: 'brL', title: '% поразок', kind: 'pct', pick: (s) => s.br, loss: true },
  ] },
];

/** Top `n` of one list: [player index, value, tally]. Ties: more games first. */
export function top(stats: Map<number, Stat>, l: List, n: number, min: number): [number, number, Tally][] {
  const rows: [number, number, Tally][] = [];
  for (const [k, s] of stats) {
    const t = l.pick(s);
    if (!t.g || (l.kind === 'pct' && t.g < min)) continue;
    const hits = l.key === 'games' ? t.g : l.loss ? t.g - t.w : t.w;
    if (!hits && l.kind === 'count') continue;
    rows.push([k, l.kind === 'pct' ? hits / t.g : hits, t]);
  }
  return rows.sort((a, b) => b[1] - a[1] || b[2].g - a[2].g || a[0] - b[0]).slice(0, n);
}
