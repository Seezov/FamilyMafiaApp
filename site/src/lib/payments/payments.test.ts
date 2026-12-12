import { describe, expect, it } from 'vitest';
import { buildLedger, chargeFor, DEFAULT_CONFIG, eventDates, judgeHints, nameResolver, orgPay, settle, toConfig, tournamentDays, weekday, type PaymentsConfig } from './payments';

const cfg: PaymentsConfig = { ...DEFAULT_CONFIG, statuses: { Студ: 'С/Ш', Орг: 'Організатор', Пер: 'Переселенець', Нов: 'С/Ш_new', Вій: 'Військовий' },
  prices: { ...DEFAULT_CONFIG.prices, events: { marathon: 300 } } };
const TUE = '2026-12-01', SAT = '2026-12-05', SUN = '2026-12-06';
const charge = (o: Partial<Parameters<typeof chargeFor>[0]>) =>
  chargeFor({ date: TUE, games: 3, player: 'A', cfg, eventType: null, ...o });

describe('chargeFor', () => {
  it('weekday prices', () => {
    expect(weekday(TUE)).toBe(2);
    expect(weekday(SUN)).toBe(7);
    expect(charge({}).amount).toBe(150);
    expect(charge({ date: SAT }).amount).toBe(200);
    expect(charge({ date: SUN }).amount).toBe(150);
  });
  it('status prices', () => {
    expect(charge({ player: 'Студ', date: SAT })).toMatchObject({ amount: 100, status: 'С/Ш' });
    expect(charge({ player: 'Пер' }).amount).toBe(50);
    for (const p of ['Орг', 'Нов', 'Вій']) expect(charge({ player: p }).amount).toBe(0);
    expect(charge({ player: 'Нов', games: 1 }).amount).toBe(50); // 1 game beats status, as in the sheet
  });
  it('special evenings', () => {
    expect(charge({ eventType: 'marathon', player: 'Орг', games: 1 }).amount).toBe(300);
    expect(charge({ eventType: 'marathon', eventPrice: 400 }).amount).toBe(400);
    expect(charge({ eventType: 'series' })).toMatchObject({ amount: 150, warning: expect.stringMatching(/Серія/) });
  });
  it('Russian, manual amount and frozen due', () => {
    expect(charge({ mark: { russian: true } }).amount).toBe(300);
    expect(charge({ mark: { amount: 75, russian: true } }).amount).toBe(75);
    expect(charge({ mark: { due: 120, status: 'С/Ш', russian: true } })).toMatchObject({ amount: 120, status: 'С/Ш' });
  });
});

describe('settle', () => {
  it('computes unpaid and income', () => {
    expect(settle(150, { card: 100 })).toEqual({ due: 150, cash: 0, card: 100, subscription: false, unpaid: 50, income: 150 });
    expect(settle(150, { card: 200 }).unpaid).toBe(-50);
    expect(settle(150, { free: 'суддя' })).toMatchObject({ unpaid: 0, income: 0, free: 'суддя' });
    expect(settle(150, { subscription: true })).toMatchObject({ unpaid: 0, income: 0 });
  });
});

describe('orgPay', () => {
  it('pays full for multi-game players, half for single, none for organizers', () => {
    const rows = [...Array(11)].map(() => ({ games: 3, status: 'Повна' })).concat([{ games: 1, status: 'С/Ш' }, { games: 2, status: 'Організатор' }]);
    expect(orgPay(rows, 20)).toEqual({ multi: 11, single: 1, amount: 230 });
  });
});

describe('judgeHints', () => {
  it('lists hosts of all or all-but-one games', () => {
    expect(judgeHints([{ host: 'Луна' }, { host: 'Луна' }, { host: 'Луна' }, { host: 'Braun' }])).toEqual([{ host: 'Луна', hosted: 3, total: 4 }]);
  });
});

describe('toConfig legacy', () => {
  it('maps students and organizers to statuses', () => {
    const legacy = toConfig({ prices: { weekday: { 6: 200, 7: 200 }, student: 100, single: 50, events: {} }, students: ['A'], organizers: ['B'], telegram: {}, startSeason: 32 });
    expect(legacy.statuses).toEqual({ A: 'С/Ш', B: 'Організатор' });
    expect(legacy.organizers).toEqual(['B']);
    expect(legacy.fromDate).toBe('');
    expect(legacy.prices.weekday['7']).toBe(200);
  });
});

describe('tournament dates', () => {
  it('parses the list formats', () => {
    expect(tournamentDays('04.12.2026')).toEqual(['2026-12-04']);
    expect(tournamentDays('06–08.12.2026')).toEqual(['2026-12-06', '2026-12-07', '2026-12-08']);
    expect(tournamentDays('30.11–01.12.2026')).toEqual(['2026-11-30', '2026-12-01']);
    expect(tournamentDays('31.12.2026–01.01.2027')).toEqual(['2026-12-31', '2027-01-01']);
    expect(tournamentDays('12.2026')).toEqual([]);
  });
  it('maps types from the season on; a multi-day tournament is a series', () => {
    const m = eventDates([
      { season: 31, type: 'marathon', date: '05.11.2026' },
      { season: 32, type: 'marathon', date: '05.12.2026' },
      { season: 32, type: 'tournament', date: '12–13.12.2026' },
      { season: 32, type: 'tournament', date: '20.12.2026' },
    ], 32);
    expect([...m]).toEqual([['2026-12-05', 'marathon'], ['2026-12-12', 'series'], ['2026-12-13', 'series'], ['2026-12-20', 'tournament']]);
  });
});

// TODO Task 2: buildLedger is rewritten
describe.skip('buildLedger', () => {
  const games = [
    { season: 31, date: '2026-11-29', players: ['A'] },
    { season: 32, date: TUE, players: ['A', 'B', 'Орг'] },
    { season: 32, date: TUE, players: ['A', 'Орг'] },
    { season: 32, date: SAT, players: ['A', 'B'] },
  ];
  const r = buildLedger({
    games, cfg,
    days: [{ date: SAT, eventType: null, marks: { B: { russian: true } } }],
    records: [{ id: 'x', player: 'A', amount: 100, date: '2026-12-06', note: '', byEmail: 'a@x' }, { id: 'y', player: 'C', amount: 50, date: SUN, note: '', byEmail: 'a@x' }],
    auto: new Map([[SAT, 'marathon' as const]]),
  });
  it('charges each evening once, skipping earlier seasons', () => {
    const a = r.players.find((p) => p.player === 'A')!;
    expect(a.evenings.map((e) => [e.date, e.games, e.charge.amount])).toEqual([[SAT, 1, 300], [TUE, 2, 150]]);
    expect([a.charged, a.paid, a.debt]).toEqual([450, 100, 350]);
  });
  it('applies marks and the auto event type; sorts by debt', () => {
    expect(r.players.map((p) => [p.player, p.debt])).toEqual([['B', 650], ['A', 350], ['Орг', 0], ['C', -50]]);
    expect(r.days.map((d) => [d.date, d.eventType, d.total])).toEqual([[SAT, 'marathon', 900], [TUE, null, 150 + 50]]);
  });
  it("'none' overrides the tournament list", () => {
    const r2 = buildLedger({ games, cfg, days: [{ date: SAT, eventType: 'none', marks: {} }], records: [], auto: new Map([[SAT, 'marathon' as const]]) });
    expect(r2.days[0].eventType).toBeNull();
    expect(r2.days[0].total).toBe(100); // A and B each played one game there
  });
});

describe('helpers', () => {
  it('resolves nicknames case-insensitively', () => {
    const res = nameResolver([{ name: 'Seezov', nicknames: ['Seezov', 'Сізов'] }]);
    expect(res('сізов')).toBe('Seezov');
    expect(res(' Гість ')).toBe('Гість');
  });
  it('fills a partial config', () => {
    const c = toConfig({ statuses: { X: 'С/Ш' }, prices: { statuses: { 'С/Ш': 80 }, events: { marathon: 250, bogus: 1 } } });
    expect(c.prices.statuses['С/Ш']).toBe(80);
    expect(c.prices.weekday['6']).toBe(200);
    expect(c.prices.events).toEqual({ marathon: 250 });
    expect(c.statuses).toEqual({ X: 'С/Ш' });
    expect(c.orgPerPlayer).toBe(20);
  });
});
