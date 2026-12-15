// Subscriptions («Абонементи») and banked free evenings («Безкоштовні»), as the treasurer sheet's tabs of those names.
// Played evenings are not typed: they come from the saved evenings on /payments/ («Абон.» ticked, or «Безкошт.» = «з банку»).
import { isPayMethod, type DayView, type PayMethod } from '../payments/payments';

export interface SubType { name: string; price: number; evenings: number; days: number }
/** The sheet's «Data» tab; the unlimited kinds get 30 + 7 days. */
export const SUB_TYPES: readonly SubType[] = [
  { name: 'Безлімітний', price: 2000, evenings: 21, days: 37 },
  { name: 'Стандарт', price: 1850, evenings: 17, days: 30 },
  { name: 'Безлімітний школяр', price: 1350, evenings: 21, days: 37 },
  { name: 'Стандарт школяр', price: 1150, evenings: 17, days: 30 },
  { name: 'Винагорода', price: 0, evenings: 17, days: 30 },
];
/** The «Безкошт.» reason that takes an evening from the player's bank. */
export const BANK_REASON = 'з банку';
export const SUBSCRIPTION_CATEGORY = 'Абонементи';
/** A freeze pauses the subscription for this many days. */
export const FREEZE_DAYS = 7;

export interface Subscription {
  id: string; player: string; type: string; bought: string; price: number; evenings: number; days: number;
  method: PayMethod; receiver: string;
  /** '' = never frozen. */
  freeze: string;
  /** Evenings played before the site counted them. */
  before: number;
  note: string;
}
export interface FreeGrant { id: string; player: string; count: number; reason: string; given: string; until: string }

export interface SubView extends Subscription { end: string; resume: string; dates: string[]; used: number; left: number; valid: boolean }
export interface GrantView extends FreeGrant { dates: string[]; used: number; left: number; valid: boolean }
export interface Unbacked { date: string; player: string; kind: 'sub' | 'bank' }
export interface SubsView {
  subs: SubView[]; grants: GrantView[]; unbacked: Unbacked[];
  /** Per player: left on valid subscriptions (null = none valid), left in valid grants (0 = none). */
  status: Map<string, { subLeft: number | null; bankLeft: number }>;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;
const toMs = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));

export function addDays(date: string, n: number): string {
  return new Date(toMs(date) + n * DAY_MS).toISOString().slice(0, 10);
}
const daysBetween = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / DAY_MS);

/** The sheet's formula: with a freeze on F the rest of the term starts again on F + 7. */
export function subEnd(s: Subscription): { end: string; resume: string } {
  const end = addDays(s.bought, s.days);
  if (!s.freeze) return { end, resume: '' };
  const resume = addDays(s.freeze, FREEZE_DAYS);
  return { end: addDays(resume, daysBetween(s.freeze, end)), resume };
}

/** Every saved evening's subscription and bank marks go, in date order, to the first subscription (earliest bought) or
 * grant (expiring first) that covers the date and has evenings left; the rest are «not backed». */
export function buildSubs(input: { subs: Subscription[]; grants: FreeGrant[]; days: DayView[]; today: string }): SubsView {
  const { today } = input;
  const subs: SubView[] = input.subs
    .map((s) => ({ ...s, ...subEnd(s), dates: [] as string[], used: s.before, left: 0, valid: false }))
    .sort((a, b) => a.bought.localeCompare(b.bought) || a.id.localeCompare(b.id));
  const grants: GrantView[] = input.grants
    .map((g) => ({ ...g, dates: [] as string[], used: 0, left: 0, valid: false }))
    .sort((a, b) => a.until.localeCompare(b.until) || a.id.localeCompare(b.id));
  const unbacked: Unbacked[] = [];
  const covers = (s: SubView, date: string) =>
    s.bought <= date && date <= s.end && !(s.freeze && s.freeze <= date && date < s.resume);

  const days = input.days.filter((d) => d.saved).sort((a, b) => a.date.localeCompare(b.date));
  for (const d of days) {
    for (const r of d.rows) {
      if (r.pay.subscription) {
        const s = subs.find((x) => x.player === r.player && covers(x, d.date) && x.used < x.evenings);
        if (s) { s.used++; s.dates.push(d.date); } else unbacked.push({ date: d.date, player: r.player, kind: 'sub' });
      }
      if (r.pay.free === BANK_REASON) {
        const g = grants.find((x) => x.player === r.player && x.given <= d.date && d.date <= x.until && x.used < x.count);
        if (g) { g.used++; g.dates.push(d.date); } else unbacked.push({ date: d.date, player: r.player, kind: 'bank' });
      }
    }
  }

  const status = new Map<string, { subLeft: number | null; bankLeft: number }>();
  const of = (p: string) => status.get(p) ?? status.set(p, { subLeft: null, bankLeft: 0 }).get(p)!;
  for (const s of subs) {
    s.left = Math.max(0, s.evenings - s.used);
    s.valid = s.left > 0 && today <= s.end;
    const st = of(s.player);
    if (s.valid) st.subLeft = (st.subLeft ?? 0) + s.left;
  }
  for (const g of grants) {
    g.left = Math.max(0, g.count - g.used);
    g.valid = g.left > 0 && today <= g.until;
    const st = of(g.player);
    if (g.valid) st.bankLeft += g.left;
  }
  return { subs, grants, unbacked, status };
}

const isInt = (v: number, lo: number, hi: number) => Number.isInteger(v) && v >= lo && v <= hi;
const numOf = (s: string | undefined) => (s === undefined || s.trim() === '' ? NaN : Number(s));

/** Subscription form → fields, or an error text. */
export function readSub(f: Record<string, string>): Omit<Subscription, 'id'> | string {
  const player = (f.player ?? '').trim();
  if (!player || player.length > 60) return 'Вкажи гравця.';
  const type = (f.type ?? '').trim();
  if (!type || type.length > 40) return 'Вибери тип.';
  if (!DATE.test(f.bought ?? '')) return 'Вкажи дату купівлі.';
  const price = Math.round(numOf(f.price) * 100) / 100;
  if (!(price >= 0 && price <= 1_000_000)) return 'Ціна — від 0 до 1 000 000.';
  const evenings = numOf(f.evenings);
  if (!isInt(evenings, 1, 100)) return 'Кількість вечорів — ціле число від 1 до 100.';
  const days = numOf(f.days);
  if (!isInt(days, 1, 400)) return 'Тривалість — ціле число днів від 1 до 400.';
  if (!isPayMethod(f.method)) return 'Вибери: готівка чи карта.';
  const receiver = (f.receiver ?? '').trim();
  if (receiver.length > 60) return 'Хто прийняв — до 60 символів.';
  const freeze = (f.freeze ?? '').trim();
  if (freeze && !DATE.test(freeze)) return 'Дата заморозки — у форматі дати.';
  if (freeze && freeze < f.bought) return 'Заморозка не може бути раніше за купівлю.';
  const before = (f.before ?? '').trim() === '' ? 0 : numOf(f.before);
  if (!isInt(before, 0, 100)) return '«Зіграно до сайту» — ціле число від 0 до 100.';
  const note = (f.note ?? '').trim();
  if (note.length > 200) return 'Коментар — до 200 символів.';
  return { player, type, bought: f.bought, price, evenings, days, method: f.method, receiver, freeze, before, note };
}

/** Grant form → fields, or an error text. */
export function readGrant(f: Record<string, string>): Omit<FreeGrant, 'id'> | string {
  const player = (f.player ?? '').trim();
  if (!player || player.length > 60) return 'Вкажи гравця.';
  const count = numOf(f.count);
  if (!isInt(count, 1, 500)) return 'Кількість — ціле число від 1 до 500.';
  const reason = (f.reason ?? '').trim();
  if (reason.length > 100) return '«За що» — до 100 символів.';
  if (!DATE.test(f.given ?? '')) return 'Вкажи дату видачі.';
  if (!DATE.test(f.until ?? '')) return 'Вкажи, до коли діє.';
  if (f.until < f.given) return '«Діє до» має бути не раніше за дату видачі.';
  return { player, count, reason, given: f.given, until: f.until };
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const int = (v: unknown) => typeof v === 'number' && Number.isInteger(v);

export function subFromDoc(id: string, d: Record<string, unknown>): Subscription | null {
  if (typeof d.player !== 'string' || !d.player || !DATE.test(str(d.bought)) || !isPayMethod(d.method)) return null;
  if (typeof d.price !== 'number' || !int(d.evenings) || !int(d.days)) return null;
  return {
    id, player: d.player, type: str(d.type), bought: str(d.bought), price: d.price, evenings: d.evenings as number,
    days: d.days as number, method: d.method, receiver: str(d.receiver), freeze: DATE.test(str(d.freeze)) ? str(d.freeze) : '',
    before: int(d.before) ? (d.before as number) : 0, note: str(d.note),
  };
}

export function grantFromDoc(id: string, d: Record<string, unknown>): FreeGrant | null {
  if (typeof d.player !== 'string' || !d.player || !int(d.count) || !DATE.test(str(d.given)) || !DATE.test(str(d.until))) return null;
  return { id, player: d.player, count: d.count as number, reason: str(d.reason), given: str(d.given), until: str(d.until) };
}
