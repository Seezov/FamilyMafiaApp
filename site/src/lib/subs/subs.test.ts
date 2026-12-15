import { describe, expect, it } from 'vitest';
import type { DayView } from '../payments/payments';
import {
  addDays, BANK_REASON, buildSubs, grantFromDoc, readGrant, readSub, subEnd, subFromDoc, SUB_TYPES, type FreeGrant, type Subscription,
} from './subs';

const sub = (extra: Partial<Subscription> = {}): Subscription => ({
  id: 'S1', player: 'Скай', type: 'Стандарт', bought: '2026-12-01', price: 1850, evenings: 17, days: 30, method: 'card',
  receiver: 'Луна', freeze: '', before: 0, note: '', ...extra,
});
const grant = (extra: Partial<FreeGrant> = {}): FreeGrant => ({
  id: 'G1', player: 'Скай', count: 2, reason: 'Переплата', given: '2026-12-01', until: '2026-12-31', ...extra,
});
type Mark = { player: string; subscription?: boolean; free?: string };
const day = (date: string, marks: Mark[], saved = true) => ({
  date, saved, rows: marks.map((m) => ({ player: m.player, pay: { subscription: !!m.subscription, ...(m.free ? { free: m.free } : {}) } })),
}) as unknown as DayView;
const subDay = (date: string, player = 'Скай') => day(date, [{ player, subscription: true }]);
const bankDay = (date: string, player = 'Скай') => day(date, [{ player, free: BANK_REASON }]);

describe('dates', () => {
  it('addDays crosses months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-02-27', 2)).toBe('2026-03-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('end = bought + days; a freeze moves it by the frozen week', () => {
    expect(subEnd(sub())).toEqual({ end: '2026-12-31', resume: '' });
    expect(subEnd(sub({ freeze: '2026-12-10' }))).toEqual({ end: '2027-01-07', resume: '2026-12-17' });
  });
  it('types follow the sheet', () => {
    expect(SUB_TYPES.map((t) => [t.name, t.price, t.evenings, t.days])).toEqual([
      ['Безлімітний', 2000, 21, 37], ['Стандарт', 1850, 17, 30], ['Безлімітний школяр', 1350, 21, 37],
      ['Стандарт школяр', 1150, 17, 30], ['Винагорода', 0, 17, 30],
    ]);
  });
});

describe('buildSubs', () => {
  const run = (subs: Subscription[], days: DayView[], grants: FreeGrant[] = [], today = '2026-12-15') =>
    buildSubs({ subs, grants, days, today });

  it('counts saved evenings with «Абон.» plus the ones played before the site', () => {
    const v = run([sub({ before: 3 })], [subDay('2026-12-02'), subDay('2026-12-05'), day('2026-12-06', [{ player: 'Скай', subscription: true }], false)]);
    expect(v.subs[0]).toMatchObject({ used: 5, left: 12, valid: true, end: '2026-12-31', dates: ['2026-12-02', '2026-12-05'] });
    expect(v.status.get('Скай')).toEqual({ subLeft: 12, bankLeft: 0 });
    expect(v.unbacked).toEqual([]);
  });
  it('overlapping subscriptions: the earliest bought first, then the next', () => {
    const a = sub({ id: 'A', evenings: 1 }), b = sub({ id: 'B', bought: '2026-12-03' });
    const v = run([b, a], [subDay('2026-12-04'), subDay('2026-12-05')]);
    const by = Object.fromEntries(v.subs.map((s) => [s.id, s]));
    expect(by.A).toMatchObject({ used: 1, left: 0, valid: false, dates: ['2026-12-04'] });
    expect(by.B).toMatchObject({ used: 1, left: 16, valid: true, dates: ['2026-12-05'] });
    expect(v.status.get('Скай')?.subLeft).toBe(16);
  });
  it('an evening before the purchase, after the end or in the freeze week is not backed', () => {
    const v = run([sub({ bought: '2026-12-05', freeze: '2026-12-10' })],
      [subDay('2026-12-04'), subDay('2026-12-12'), subDay('2026-12-17'), subDay('2027-01-13')], [], '2026-12-20');
    expect(v.subs[0].dates).toEqual(['2026-12-17']);
    expect(v.unbacked).toEqual([
      { date: '2026-12-04', player: 'Скай', kind: 'sub' }, { date: '2026-12-12', player: 'Скай', kind: 'sub' },
      { date: '2027-01-13', player: 'Скай', kind: 'sub' },
    ]);
  });
  it('an expired subscription is not valid and gives no subLeft', () => {
    const v = run([sub()], [], [], '2027-01-01');
    expect(v.subs[0].valid).toBe(false);
    expect(v.status.get('Скай')?.subLeft ?? null).toBeNull();
  });
  it('bank: «з банку» goes to the grant that expires first; none left → not backed', () => {
    const g1 = grant({ id: 'G1', count: 1, until: '2027-03-01' }), g2 = grant({ id: 'G2', count: 1, until: '2026-12-20' });
    const v = run([], [bankDay('2026-12-02'), bankDay('2026-12-03'), bankDay('2026-12-04'), day('2026-12-05', [{ player: 'Скай', free: 'суддя' }])], [g1, g2]);
    const by = Object.fromEntries(v.grants.map((g) => [g.id, g]));
    expect(by.G2).toMatchObject({ used: 1, left: 0, valid: false, dates: ['2026-12-02'] });
    expect(by.G1).toMatchObject({ used: 1, left: 0, dates: ['2026-12-03'] });
    expect(v.unbacked).toEqual([{ date: '2026-12-04', player: 'Скай', kind: 'bank' }]);
  });
  it('an expired grant keeps its used evenings but is not in bankLeft', () => {
    const v = run([], [bankDay('2026-12-02')], [grant({ count: 3, until: '2026-12-10' }), grant({ id: 'G2', player: 'Фрау', count: 2 })]);
    expect(v.grants.find((g) => g.id === 'G1')).toMatchObject({ used: 1, left: 2, valid: false });
    expect(v.status.get('Скай')).toEqual({ subLeft: null, bankLeft: 0 });
    expect(v.status.get('Фрау')).toEqual({ subLeft: null, bankLeft: 2 });
  });
  it('an evening outside the grant dates is not backed', () => {
    const v = run([], [bankDay('2026-11-30')], [grant()]);
    expect(v.unbacked).toEqual([{ date: '2026-11-30', player: 'Скай', kind: 'bank' }]);
  });
});

describe('forms', () => {
  const f = { player: ' Скай ', type: 'Стандарт', bought: '2026-12-01', price: '1850', evenings: '17', days: '30', method: 'card',
    receiver: 'Луна', freeze: '', before: '2', note: ' n ' };
  it('readSub parses numbers and trims', () => {
    expect(readSub(f)).toEqual({ player: 'Скай', type: 'Стандарт', bought: '2026-12-01', price: 1850, evenings: 17, days: 30,
      method: 'card', receiver: 'Луна', freeze: '', before: 2, note: 'n' });
    expect(readSub({ ...f, freeze: '2026-12-10' })).toMatchObject({ freeze: '2026-12-10' });
  });
  it('readSub errors', () => {
    expect(readSub({ ...f, player: ' ' })).toBe('Вкажи гравця.');
    expect(readSub({ ...f, method: '' })).toBe('Вибери: готівка чи карта.');
    expect(readSub({ ...f, evenings: '0' })).toBe('Кількість вечорів — ціле число від 1 до 100.');
    expect(readSub({ ...f, bought: '' })).toBe('Вкажи дату купівлі.');
    expect(readSub({ ...f, price: '-5' })).toBe('Ціна — від 0 до 1 000 000.');
    expect(readSub({ ...f, freeze: '2026-11-01' })).toBe('Заморозка не може бути раніше за купівлю.');
  });
  it('readGrant', () => {
    expect(readGrant({ player: 'Фрау', count: '2', reason: ' Переплата ', given: '2026-12-01', until: '2026-12-31' }))
      .toEqual({ player: 'Фрау', count: 2, reason: 'Переплата', given: '2026-12-01', until: '2026-12-31' });
    expect(readGrant({ player: 'Фрау', count: '0', reason: '', given: '2026-12-01', until: '2026-12-31' })).toBe('Кількість — ціле число від 1 до 500.');
    expect(readGrant({ player: 'Фрау', count: '2', reason: '', given: '2026-12-01', until: '2026-11-30' })).toBe('«Діє до» має бути не раніше за дату видачі.');
  });
  it('fromDoc rejects bad shapes', () => {
    const { id, ...rest } = sub();
    expect(subFromDoc(id, rest)).toEqual(sub());
    expect(subFromDoc('x', { ...rest, method: 'x' })).toBeNull();
    expect(subFromDoc('x', { ...rest, evenings: '17' })).toBeNull();
    const { id: gid, ...g } = grant();
    expect(grantFromDoc(gid, g)).toEqual(grant());
    expect(grantFromDoc('x', { ...g, count: null })).toBeNull();
  });
});
