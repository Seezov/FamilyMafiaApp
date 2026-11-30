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

const MONTHS = ['січень', 'лютий', 'березень', 'квітень', 'травень', 'червень', 'липень', 'серпень', 'вересень', 'жовтень', 'листопад', 'грудень'];
const MONTHS_SHORT = ['січ', 'лют', 'бер', 'квіт', 'трав', 'черв', 'лип', 'серп', 'вер', 'жовт', 'лист', 'груд'];

/** Month span of the dated days, e.g. «вересень — листопад 2026» (short: «вер — лист 2026»); '' with no dates.
 * Dates over OUTLIER_DAYS from the median are left out: the old sheets have typos like 0202-12-11 or a swapped day and month. */
const OUTLIER_DAYS = 100;
export function monthSpan(dates: (string | null)[], short = false): string {
  const all = dates.filter((d): d is string => !!d).sort();
  if (!all.length) return '';
  const t = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;
  const mid = t(all[Math.floor(all.length / 2)]);
  const ds = all.filter((d) => Math.abs(t(d) - mid) <= OUTLIER_DAYS);
  const m = short ? MONTHS_SHORT : MONTHS;
  const [y1, m1] = ds[0].split('-').map(Number);
  const [y2, m2] = ds.at(-1)!.split('-').map(Number);
  return y1 === y2 && m1 === m2 ? `${m[m1 - 1]} ${y1}`
    : y1 === y2 ? `${m[m1 - 1]} — ${m[m2 - 1]} ${y2}` : `${m[m1 - 1]} ${y1} — ${m[m2 - 1]} ${y2}`;
}
