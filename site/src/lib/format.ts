export const pct = (v: number, digits = 0) => `${(v * 100).toFixed(digits)}%`;

/** WR colour band; the percentage is rounded to one decimal first, as the app does. */
export function wrTone(v: number | undefined): 'good' | 'mid' | 'low' | undefined {
  if (v === undefined) return undefined;
  const p = Math.round(v * 1000) / 10;
  return p >= 50 ? 'good' : p >= 35 ? 'mid' : 'low';
}

/** `n` with the Ukrainian form for it: [one, few, many], e.g. ['гра', 'гри', 'ігор']. */
export function ukCount(n: number, forms: readonly [string, string, string]): string {
  return `${n} ${ukWord(n, forms)}`;
}

/** Just the Ukrainian form for `n` (see [ukCount]). */
export function ukWord(n: number, [one, few, many]: readonly [string, string, string]): string {
  const d = n % 10, h = n % 100;
  return h >= 11 && h <= 14 ? many : d === 1 ? one : d >= 2 && d <= 4 ? few : many;
}

export const GAMES = ['гра', 'гри', 'ігор'] as const;
export const PLAYERS = ['гравець', 'гравці', 'гравців'] as const;

export const MONTHS = ['січень', 'лютий', 'березень', 'квітень', 'травень', 'червень', 'липень', 'серпень', 'вересень', 'жовтень', 'листопад', 'грудень'];
const MONTHS_SHORT = ['січ', 'лют', 'бер', 'квіт', 'трав', 'черв', 'лип', 'серп', 'вер', 'жовт', 'лист', 'груд'];

/** Months of a club season, e.g. «вересень — листопад 2026» (short: «вер — лист 2026»); '' with no dates.
 * Club seasons follow the seasons of the year (winter = December–February), so the span is the season(s) of the year holding
 * at least MIN_SHARE of the game days: a few games logged a month early or late, or a typo date (0202-12-11, a swapped day
 * and month), do not stretch it. */
const MIN_SHARE = 0.2;
export function monthSpan(dates: (string | null)[], short = false): string {
  // Quarter key: year * 4 + (0 winter, 1 spring, 2 summer, 3 autumn); December belongs to the next year's winter.
  const keys = dates.filter((d): d is string => !!d).map((d) => {
    const [y, m] = d.split('-').map(Number);
    return m === 12 ? (y + 1) * 4 : y * 4 + Math.floor(m / 3);
  });
  if (!keys.length) return '';
  const count = new Map<number, number>();
  for (const k of keys) count.set(k, (count.get(k) ?? 0) + 1);
  const kept = [...count].filter(([, c]) => c / keys.length >= MIN_SHARE).map(([k]) => k);
  const from = Math.min(...kept), to = Math.max(...kept);
  const m = short ? MONTHS_SHORT : MONTHS;
  // Winter starts in December of the previous year.
  const [y1, m1] = from % 4 === 0 ? [from / 4 - 1, 12] : [Math.floor(from / 4), (from % 4) * 3];
  const [y2, m2] = [Math.floor(to / 4), (to % 4) * 3 + 2];
  return y1 === y2 ? `${m[m1 - 1]} — ${m[m2 - 1]} ${y2}` : `${m[m1 - 1]} ${y1} — ${m[m2 - 1]} ${y2}`;
}
