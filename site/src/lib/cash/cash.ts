// Cash flow (/payments/cash/): balance and journal from the manual entries, the saved evenings and old-debt repayments.
import { isPayMethod, type DayView, type PayMethod, type PaymentRecord } from '../payments/payments';
import { EVENING_CATEGORY, REPAYMENT_CATEGORY, TRANSFER_CATEGORY } from './categories';
import { SUBSCRIPTION_CATEGORY, type Subscription } from '../subs/subs';

export type EntryKind = 'income' | 'expense' | 'transfer';
const KINDS: readonly EntryKind[] = ['income', 'expense', 'transfer'];
export interface CashEntry { id: string; date: string; kind: EntryKind; amount: number; method: PayMethod; category: string; note: string; byEmail: string }
export interface CashAccount { name: string; amount: number; inCard: boolean }
export interface CashConfig { opening: { cash: number; card: number }; accounts: CashAccount[] }
export const EMPTY_CASH: CashConfig = { opening: { cash: 0, card: 0 }, accounts: [] };

export interface CashRow {
  id: string; date: string; kind: EntryKind; amount: number; method: PayMethod; category: string; note: string;
  /** null = a manual entry; otherwise the row comes from a saved evening, a repayment or a sold subscription and is not
   * editable here. */
  auto: 'evening' | 'repayment' | 'subscription' | null;
  /** The evening's date or the player, for linking back. */
  ref: string;
}
export interface CashView {
  fromDate: string;
  balance: { cash: number; card: number; total: number };
  /** inCard = Σ accounts in the card; check = card − inCard (0 when they agree); outside = Σ the other accounts. */
  accounts: { inCard: number; check: number; outside: number };
  rows: CashRow[];
  unsavedEvenings: number;
  noMethod: PaymentRecord[];
  /** Manual «Абонементи» entries from fromDate: sales now come in from /payments/subs/, so one may be counted twice. */
  manualSubs: number;
}

const cents = (x: number) => Math.round(x * 100) / 100;
const other = (m: PayMethod): PayMethod => (m === 'cash' ? 'card' : 'cash');

/** Everything dated on or after fromDate; nothing at all while fromDate is empty. Newest first. */
export function buildCash(input: { fromDate: string; config: CashConfig; entries: CashEntry[]; days: DayView[]; records: PaymentRecord[]; subs?: Subscription[] }): CashView {
  const { fromDate, config } = input;
  const inRange = (date: string) => fromDate !== '' && date >= fromDate;
  const rows: CashRow[] = [];
  for (const e of input.entries) {
    if (!inRange(e.date)) continue;
    rows.push({ id: e.id, date: e.date, kind: e.kind, amount: e.amount, method: e.method, category: e.category, note: e.note, auto: null, ref: '' });
  }
  let unsavedEvenings = 0;
  for (const d of input.days) {
    if (!inRange(d.date)) continue;
    if (!d.saved) { unsavedEvenings++; continue; }
    for (const method of ['cash', 'card'] as const) {
      const amount = d.totals[method];
      if (amount) rows.push({ id: `ev-${d.date}-${method}`, date: d.date, kind: 'income', amount, method, category: EVENING_CATEGORY,
        note: `${d.rows.length} гравців`, auto: 'evening', ref: d.date });
    }
  }
  const noMethod: PaymentRecord[] = [];
  for (const r of input.records) {
    if (!inRange(r.date)) continue;
    if (!r.method) { noMethod.push(r); continue; }
    rows.push({ id: `rec-${r.id}`, date: r.date, kind: 'income', amount: r.amount, method: r.method, category: REPAYMENT_CATEGORY,
      note: r.player + (r.note ? ` · ${r.note}` : ''), auto: 'repayment', ref: r.player });
  }
  for (const s of input.subs ?? []) {
    if (!inRange(s.bought) || !(s.price > 0)) continue;
    rows.push({ id: `sub-${s.id}`, date: s.bought, kind: 'income', amount: s.price, method: s.method, category: SUBSCRIPTION_CATEGORY,
      note: `${s.player} · ${s.type}`, auto: 'subscription', ref: s.player });
  }
  rows.sort((a, b) => b.date.localeCompare(a.date) || Number(a.auto !== null) - Number(b.auto !== null) || a.id.localeCompare(b.id));

  const sum = { cash: config.opening.cash, card: config.opening.card };
  for (const r of rows) {
    if (r.kind === 'income') sum[r.method] += r.amount;
    else if (r.kind === 'expense') sum[r.method] -= r.amount;
    else { sum[r.method] -= r.amount; sum[other(r.method)] += r.amount; }
  }
  const cash = cents(sum.cash), card = cents(sum.card);
  const inCard = cents(config.accounts.filter((a) => a.inCard).reduce((s, a) => s + a.amount, 0));
  const outside = cents(config.accounts.filter((a) => !a.inCard).reduce((s, a) => s + a.amount, 0));
  return {
    fromDate, balance: { cash, card, total: cents(cash + card) },
    accounts: { inCard, check: cents(card - inCard), outside },
    rows, unsavedEvenings, noMethod,
    manualSubs: rows.filter((r) => r.auto === null && r.category === SUBSCRIPTION_CATEGORY).length,
  };
}

/** Income and expense per method in one month ('YYYY-MM'); transfers are neither. */
export function monthTotals(rows: CashRow[], month: string) {
  const t = { income: { cash: 0, card: 0 }, expense: { cash: 0, card: 0 } };
  for (const r of rows) if (r.date.startsWith(month) && r.kind !== 'transfer') t[r.kind][r.method] += r.amount;
  for (const k of ['income', 'expense'] as const) for (const m of ['cash', 'card'] as const) t[k][m] = cents(t[k][m]);
  return t;
}

/** Distinct months of the rows, newest first, always with today's month. */
export function months(rows: CashRow[], today: string): string[] {
  return [...new Set([today.slice(0, 7), ...rows.map((r) => r.date.slice(0, 7))])].sort().reverse();
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function cashConfigFromDoc(d: unknown): CashConfig {
  if (!d || typeof d !== 'object') return { opening: { ...EMPTY_CASH.opening }, accounts: [] };
  const o = d as Record<string, unknown>;
  const op = (o.opening && typeof o.opening === 'object' ? o.opening : {}) as Record<string, unknown>;
  const accounts = (Array.isArray(o.accounts) ? o.accounts : [])
    .filter((a): a is Record<string, unknown> => !!a && typeof a === 'object' && typeof (a as Record<string, unknown>).name === 'string')
    .map((a) => ({ name: a.name as string, amount: num(a.amount), inCard: a.inCard === true }));
  return { opening: { cash: num(op.cash), card: num(op.card) }, accounts };
}

export function entryFromDoc(id: string, d: Record<string, unknown>): CashEntry | null {
  if (!KINDS.includes(d.kind as EntryKind) || !isPayMethod(d.method) || typeof d.amount !== 'number' || typeof d.date !== 'string') return null;
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  return { id, date: d.date, kind: d.kind as EntryKind, amount: d.amount, method: d.method, category: str(d.category), note: str(d.note), byEmail: str(d.createdByEmail) };
}

export type EntryInput = Omit<CashEntry, 'id' | 'byEmail'>;

/** Entry form values → entry, or an error text. Entries before fromDate (or while it is unset) are refused: the journal
 * would never show them, so they could not be edited or deleted. */
export function readEntry(f: { kind: string; date: string; amount: string; method: string; category: string; note: string }, fromDate: string): EntryInput | string {
  if (!fromDate) return 'Спершу задай дату початку на сторінці Вечори.';
  const kind = f.kind as EntryKind;
  if (!KINDS.includes(kind)) return 'Невідомий тип запису.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) return 'Вкажи дату.';
  if (f.date < fromDate) return `Дата не може бути раніше за ${fromDate.split('-').reverse().join('.')} (дата початку).`;
  const amount = cents(Number(f.amount));
  if (!(amount > 0 && amount <= 1_000_000)) return 'Сума має бути більшою за 0 і не більшою за 1 000 000.';
  if (!isPayMethod(f.method)) return kind === 'transfer' ? 'Вибери, звідки переміщуєш.' : 'Вибери: готівка чи карта.';
  const category = kind === 'transfer' ? TRANSFER_CATEGORY : f.category.trim();
  if (!category || category.length > 60) return 'Вибери статтю.';
  const note = f.note.trim();
  if (note.length > 200) return 'Коментар — до 200 символів.';
  return { date: f.date, kind, amount, method: f.method, category, note };
}
