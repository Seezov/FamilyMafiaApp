// P&L by month (/payments/pnl/), as the treasurer sheet's «P&L» tab: income and expense per category, the result, and
// the income forgone on free games (outside the result).
import { ORGANIZER, type DayView, type PaymentRecord } from '../payments/payments';
import type { CashEntry } from './cash';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from './categories';
import { SUBSCRIPTION_CATEGORY, type Subscription } from '../subs/subs';

/** What one organizer's free evening is worth in «Недоотриманий дохід» (the sheet's constant). */
export const ORGANIZER_FREE_VALUE = 100;
export const EVENINGS_ROW = 'Ігрові вечори';
export const REPAYMENTS_ROW = 'Погашення боргів';

export interface PnlRow { name: string; byMonth: Record<string, number>; total: number }
export interface PnlView {
  months: string[];
  income: PnlRow[]; expense: PnlRow[];
  incomeTotal: PnlRow; expenseTotal: PnlRow; result: PnlRow;
  freePlayers: PnlRow; freeOrganizers: PnlRow; orgPayRef: PnlRow;
  unsavedEvenings: number;
}

const cents = (x: number) => Math.round(x * 100) / 100;

/** Accumulates amounts per row name and month; rounds at the end. */
class Sums {
  private m = new Map<string, Record<string, number>>();
  add(name: string, date: string, amount: number) {
    const r = this.m.get(name) ?? {};
    const k = date.slice(0, 7);
    r[k] = (r[k] ?? 0) + amount;
    this.m.set(name, r);
  }
  has(name: string) { return this.m.has(name); }
  names() { return [...this.m.keys()]; }
  row(name: string): PnlRow {
    const byMonth = Object.fromEntries(Object.entries(this.m.get(name) ?? {}).map(([k, v]) => [k, cents(v)]));
    return { name, byMonth, total: cents(Object.values(byMonth).reduce((s, v) => s + v, 0)) };
  }
}

function combine(name: string, rows: PnlRow[], sign: (i: number) => number = () => 1): PnlRow {
  const byMonth: Record<string, number> = {};
  rows.forEach((r, i) => { for (const [k, v] of Object.entries(r.byMonth)) byMonth[k] = (byMonth[k] ?? 0) + sign(i) * v; });
  for (const k of Object.keys(byMonth)) byMonth[k] = cents(byMonth[k]);
  return { name, byMonth, total: cents(rows.reduce((s, r, i) => s + sign(i) * r.total, 0)) };
}

function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let [y, m] = from.slice(0, 7).split('-').map(Number);
  const end = to.slice(0, 7);
  for (let k = `${y}-${String(m).padStart(2, '0')}`; k <= end; k = `${y}-${String(m).padStart(2, '0')}`) {
    out.push(k);
    if (++m > 12) { m = 1; y++; }
  }
  return out.reverse();
}

export function buildPnl(input: { fromDate: string; today: string; entries: CashEntry[]; days: DayView[]; records: PaymentRecord[]; subs?: Subscription[] }): PnlView {
  const { fromDate } = input;
  const inRange = (d: string) => fromDate !== '' && d >= fromDate;
  const income = new Sums(), expense = new Sums(), extra = new Sums();
  let unsavedEvenings = 0;
  for (const d of input.days) {
    if (!inRange(d.date)) continue;
    if (!d.saved) { unsavedEvenings++; continue; }
    income.add(EVENINGS_ROW, d.date, d.totals.cash + d.totals.card);
    extra.add('free', d.date, d.totals.free);
    extra.add('org', d.date, d.rows.filter((r) => r.charge.status === ORGANIZER).length * ORGANIZER_FREE_VALUE);
    extra.add('orgPay', d.date, d.org.amount);
  }
  for (const r of input.records) if (inRange(r.date) && r.method) income.add(REPAYMENTS_ROW, r.date, r.amount);
  for (const s of input.subs ?? []) if (inRange(s.bought) && s.price > 0) income.add(SUBSCRIPTION_CATEGORY, s.bought, s.price);
  for (const e of input.entries) {
    if (!inRange(e.date)) continue;
    if (e.kind === 'income') income.add(e.category, e.date, e.amount);
    else if (e.kind === 'expense') expense.add(e.category, e.date, e.amount);
  }
  // Rows in the sheet's order; a category no longer in the lists still shows, at the end.
  const ordered = (s: Sums, list: readonly string[], always: string[] = []) =>
    [...always, ...list.filter((c) => s.has(c) && !always.includes(c)), ...s.names().filter((c) => !list.includes(c) && !always.includes(c))]
      .map((c) => s.row(c));
  const incomeRows = ordered(income, [SUBSCRIPTION_CATEGORY, ...INCOME_CATEGORIES], [EVENINGS_ROW, REPAYMENTS_ROW]);
  const expenseRows = ordered(expense, EXPENSE_CATEGORIES);
  const incomeTotal = combine('Доходи', incomeRows), expenseTotal = combine('Витрати', expenseRows);
  const named = (key: string, name: string) => ({ ...extra.row(key), name });
  // Every month from fromDate's to the latest of today's and any month with data (an entry dated ahead), newest first.
  const dataMonths = [incomeTotal, expenseTotal].flatMap((r) => Object.keys(r.byMonth));
  const last = [input.today.slice(0, 7), fromDate.slice(0, 7), ...dataMonths].sort().at(-1)!;
  const months = fromDate ? monthsBetween(fromDate, last) : [];
  return {
    months,
    income: incomeRows, expense: expenseRows, incomeTotal, expenseTotal,
    result: combine('Фінансовий результат', [incomeTotal, expenseTotal], (i) => (i === 0 ? 1 : -1)),
    freePlayers: named('free', 'Гравці'), freeOrganizers: named('org', 'Організатори'),
    orgPayRef: named('orgPay', 'Оплата оргу (розрахунок)'),
    unsavedEvenings,
  };
}
