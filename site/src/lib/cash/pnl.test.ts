import { describe, expect, it } from 'vitest';
import type { DayView, PaymentRecord } from '../payments/payments';
import type { CashEntry } from './cash';
import { buildPnl, EVENINGS_ROW, REPAYMENTS_ROW } from './pnl';

const FROM = '2026-12-01';
const dayv = (date: string, cash: number, card: number, o: { saved?: boolean; free?: number; statuses?: string[]; org?: number } = {}) => ({
  date, saved: o.saved ?? true,
  rows: (o.statuses ?? []).map((status) => ({ charge: { status } })),
  totals: { due: 0, income: cash + card, cash, card, subscription: 0, free: o.free ?? 0, unpaid: 0 },
  org: { multi: 0, single: 0, amount: o.org ?? 0 },
}) as unknown as DayView;
let n = 0;
const ent = (date: string, kind: CashEntry['kind'], amount: number, category: string, method: CashEntry['method'] = 'cash'): CashEntry =>
  ({ id: `e${++n}`, date, kind, amount, method, category, note: '', byEmail: '' });
const rec = (date: string, amount: number, method?: 'cash' | 'card'): PaymentRecord =>
  ({ id: `r${++n}`, player: 'А', amount, date, note: '', byEmail: '', ...(method ? { method } : {}) });

const main = () => buildPnl({
  fromDate: FROM, today: '2027-01-10',
  days: [dayv('2026-12-05', 300, 450, { org: 120 }), dayv('2026-11-28', 999, 999)],
  entries: [ent('2026-12-05', 'expense', 8000, 'Оренда'), ent('2027-01-03', 'income', 1000, 'Корпоративи', 'card'),
    ent('2026-12-06', 'transfer', 500, 'Переміщення')],
  records: [rec('2026-12-07', 200, 'card'), rec('2026-12-08', 999)],
});
const row = (rows: { name: string }[], name: string) => rows.find((r) => r.name === name) as { name: string; byMonth: Record<string, number>; total: number };

describe('buildPnl', () => {
  it('nothing while the start date is unset', () => {
    const v = buildPnl({ fromDate: '', today: '2026-12-15', days: [dayv('2026-12-05', 1, 1)], entries: [], records: [] });
    expect(v.months).toEqual([]);
    expect(v.result.total).toBe(0);
  });
  it('months from the start date to today, newest first', () => {
    expect(main().months).toEqual(['2027-01', '2026-12']);
  });
  it('income, expense and result per month', () => {
    const v = main();
    expect(row(v.income, EVENINGS_ROW).byMonth).toEqual({ '2026-12': 750 });
    expect(row(v.income, REPAYMENTS_ROW)).toMatchObject({ byMonth: { '2026-12': 200 }, total: 200 });
    expect(row(v.income, 'Корпоративи')).toMatchObject({ byMonth: { '2027-01': 1000 }, total: 1000 });
    expect(row(v.expense, 'Оренда')).toMatchObject({ byMonth: { '2026-12': 8000 }, total: 8000 });
    expect(v.incomeTotal.byMonth).toEqual({ '2026-12': 950, '2027-01': 1000 });
    expect(v.expenseTotal).toMatchObject({ byMonth: { '2026-12': 8000 }, total: 8000 });
    expect(v.result).toMatchObject({ byMonth: { '2026-12': -7050, '2027-01': 1000 }, total: -6050 });
    expect(v.orgPayRef.total).toBe(120);
  });
  it('rows follow the category lists; unused categories hidden, auto rows always shown', () => {
    const v = main();
    expect(v.income.map((r) => r.name)).toEqual([EVENINGS_ROW, REPAYMENTS_ROW, 'Корпоративи']);
    expect(v.expense.map((r) => r.name)).toEqual(['Оренда']);
    const empty = buildPnl({ fromDate: FROM, today: '2026-12-15', days: [], entries: [], records: [] });
    expect(empty.income.map((r) => r.name)).toEqual([EVENINGS_ROW, REPAYMENTS_ROW]);
    expect(empty.expense).toEqual([]);
  });
  it('forgone income: free players and organizers of saved evenings only', () => {
    const v = buildPnl({
      fromDate: FROM, today: '2026-12-15', entries: [], records: [],
      days: [dayv('2026-12-05', 0, 0, { free: 150, statuses: ['Організатор', 'Повна', 'Організатор'] }),
        dayv('2026-12-09', 0, 0, { saved: false, free: 100, statuses: ['Організатор'] })],
    });
    expect(v.freePlayers.total).toBe(150);
    expect(v.freeOrganizers).toMatchObject({ byMonth: { '2026-12': 200 }, total: 200 });
    expect(v.unsavedEvenings).toBe(1);
  });
  it('a month after today still gets its column; a start date in the future shows its month', () => {
    const v = buildPnl({ fromDate: FROM, today: '2026-12-15', days: [], records: [], entries: [ent('2027-02-01', 'expense', 50, 'Вода')] });
    expect(v.months).toEqual(['2027-02', '2027-01', '2026-12']);
    expect(v.expenseTotal.total).toBe(Object.values(v.expenseTotal.byMonth).reduce((s, x) => s + x, 0));
    expect(buildPnl({ fromDate: '2027-03-01', today: '2026-12-15', days: [], records: [], entries: [] }).months).toEqual(['2027-03']);
  });
  it('rounds to cents', () => {
    const v = buildPnl({ fromDate: FROM, today: '2026-12-15', records: [],
      days: [dayv('2026-12-05', 0, 149.25)], entries: [ent('2026-12-06', 'income', 0.1, 'Суборенда')] });
    expect(v.incomeTotal.total).toBe(149.35);
    expect(v.incomeTotal.byMonth['2026-12']).toBe(149.35);
  });
});

describe('buildPnl: subscriptions', () => {
  it('sales by the month bought, right after repayments, merged with old manual entries', () => {
    const sub = (bought: string, price: number) => ({
      id: bought, player: 'Скай', type: 'Стандарт', bought, price, evenings: 17, days: 30, method: 'card' as const, receiver: '', freeze: '', before: 0, note: '',
    });
    const v = buildPnl({ fromDate: FROM, today: '2027-01-10', days: [dayv('2026-12-05', 300, 0)], records: [rec('2026-12-07', 200, 'card')],
      entries: [ent('2026-12-09', 'income', 1000, 'Корпоративи'), ent('2026-12-10', 'income', 150, 'Абонементи')],
      subs: [sub('2026-12-03', 1850), sub('2027-01-02', 2000), sub('2026-11-02', 2000)] });
    expect(v.income.map((r) => r.name)).toEqual([EVENINGS_ROW, REPAYMENTS_ROW, 'Абонементи', 'Корпоративи']);
    expect(row(v.income, 'Абонементи')).toEqual({ name: 'Абонементи', byMonth: { '2026-12': 2000, '2027-01': 2000 }, total: 4000 });
  });
});
