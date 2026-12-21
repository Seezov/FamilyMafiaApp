import { describe, expect, it } from 'vitest';
import { playerKey } from '../profiles/core';
import { buildLedger, carryFrozen, chargeFor, dayToDoc, snapshotFromDoc, DEFAULT_CONFIG, eventDates, judgeHints, kyivToday, markReceiver, nameResolver, orgPay, parseOpening, settle, snapshotsEnabled, snapshotWrites, stableJson, toConfig, toSnapshot, tournamentDays, visibleEvenings, weekday, withSeries, type PaymentsConfig } from './payments';
import { cfg as eveCfg, day, games } from './fixtures/2026-04-30';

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
    for (const p of ['Орг', 'Нов', 'Вій']) expect(charge({ player: p, games: 1 }).amount).toBe(0); // free statuses stay free
    expect(charge({ player: 'Студ', games: 1 })).toMatchObject({ amount: 50, notes: ['1 гра'] });
    expect(charge({ player: 'Пер', games: 1 }).amount).toBe(50);
    expect(charge({ games: 1 }).amount).toBe(50);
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
  it('a frozen due holds only for the frozen game count', () => {
    const same = charge({ games: 1, mark: { due: 50, status: 'Повна', games: 1 } });
    expect(same).toMatchObject({ amount: 50, notes: ['зафіксовано'] });
    expect(same.warning).toBeUndefined();
    const more = charge({ games: 2, mark: { due: 50, status: 'Повна', games: 1 } });
    expect(more).toMatchObject({ amount: 150, status: 'Повна', warning: 'кількість ігор змінилась (було 1) — перевір і збережи' });
    expect(charge({ games: 2, mark: { due: 50, status: 'С/Ш', games: 1 } }).amount).toBe(100); // re-priced with the frozen status
    expect(charge({ games: 3, mark: { due: 120, status: 'С/Ш' } }).amount).toBe(120); // older marks without games stay frozen
  });
});

describe('settle', () => {
  it('computes unpaid and income', () => {
    expect(settle(150, { card: 100 })).toEqual({ due: 150, cash: 0, card: 100, subscription: false, unpaid: 50, income: 150 });
    expect(settle(150, { card: 200 }).unpaid).toBe(-50);
    expect(settle(150, { free: 'суддя' })).toMatchObject({ unpaid: 0, income: 0, free: 'суддя' });
    expect(settle(150, { subscription: true })).toMatchObject({ unpaid: 0, income: 0 });
    expect(settle(150, { free: '' })).toEqual({ due: 150, cash: 0, card: 0, subscription: false, unpaid: 150, income: 150 });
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

describe('buildLedger', () => {
  const run = (o: Partial<Parameters<typeof buildLedger>[0]> = {}) => buildLedger({ games, cfg: eveCfg, days: [day], records: [], auto: new Map(), ...o });
  it('reproduces the 30.04 sheet', () => {
    const { days } = run();
    expect(days[0].totals).toEqual({ due: 1400, income: 950, cash: 0, card: 950, subscription: 0, free: 450, unpaid: 0 });
    expect(days[0].org).toEqual({ multi: 11, single: 1, amount: 230 });
    expect(days[0]).toMatchObject({ organizer: 'Серпень', saved: true });
    expect(days[0].rows).toHaveLength(13);
    expect(days[0].rows.find((r) => r.player === 'Ростішка')!.receiver).toBe('Луна');
  });
  it('an underpaid player owes the rest', () => {
    const d = { ...day, marks: { ...day.marks, Скай: { card: 100 } } };
    const { days, players } = run({ days: [d] });
    expect(days[0].totals.unpaid).toBe(50);
    expect(days[0].rows.find((r) => r.player === 'Скай')!.receiver).toBe('Серпень'); // default = day organizer
    expect(players.find((p) => p.player === 'Скай')!.debt).toBe(50);
  });
  it('opening balance minus records; opening-only players have no evenings', () => {
    const { players } = run({
      cfg: { ...eveCfg, opening: { Braun: 2200 } },
      records: [{ id: 'r', player: 'Braun', amount: 200, date: '2026-05-02', note: 'готівка', byEmail: 'a@x' }],
    });
    expect(players.find((p) => p.player === 'Braun')).toMatchObject({ debt: 2000, opening: 2200, evenings: [] });
  });
  it('a record-only player is included with negative debt', () => {
    const { players } = run({ records: [{ id: 'r', player: 'Хтось', amount: 50, date: '2026-05-02', note: '', byEmail: 'a@x' }] });
    expect(players.find((p) => p.player === 'Хтось')!.debt).toBe(-50);
  });
  it('a frozen due holds; an unsaved day follows status changes', () => {
    const frozen = { ...day, marks: { ...day.marks, Ростішка: { due: 100, status: 'С/Ш', card: 50 } } };
    const r = run({ days: [frozen] }).days[0].rows.find((x) => x.player === 'Ростішка')!;
    expect(r.pay).toMatchObject({ due: 100, unpaid: 50 });
    const live = (status: string) => run({ days: [], cfg: { ...eveCfg, statuses: { ...eveCfg.statuses, Фрау: status } } }).days[0].rows.find((x) => x.player === 'Фрау')!.pay.due;
    expect([live('Повна'), live('С/Ш')]).toEqual([150, 100]);
    expect(run({ days: [] }).days[0].saved).toBe(false);
  });
  it('fromDate drops earlier evenings', () => {
    const r = run({ cfg: { ...eveCfg, fromDate: '2026-05-01' } });
    expect(r.days).toEqual([]);
    expect(r.players).toEqual([]);
  });
  it('nicknames resolve into one row', () => {
    const res = nameResolver([{ name: 'Фрау', nicknames: ['Фраучка'] }]);
    const g = games.map((x) => ({ ...x, players: x.players.map(res).concat(x.players.includes('Фрау') ? ['фраучка'].map(res) : []) }));
    expect(run({ games: g }).players.filter((p) => p.player === 'Фрау')).toHaveLength(1);
    expect(res('фраучка')).toBe('Фрау');
  });
  it('lists judge hints and cash by receiver', () => {
    const d = { ...day, marks: { ...day.marks, Скай: { cash: 150, receiver: 'Луна' } } };
    const v = run({ days: [d] }).days[0];
    expect(v.hints).toEqual([{ host: 'Луна', hosted: 4, total: 4 }]);
    expect(v.cashByReceiver).toEqual({ Луна: 150 });
  });
});

describe('snapshots', () => {
  const { players } = buildLedger({ games, cfg: eveCfg, days: [day], records: [], auto: new Map() });
  it('writes an empty snapshot for a player that left the ledger', () => {
    expect(snapshotWrites(players, new Map([[playerKey('Пішов'), stableJson({ player: 'Пішов', debt: 50, opening: 0, evenings: [], records: [] })]])).get(playerKey('Пішов')))
      .toEqual({ player: 'Пішов', debt: 0, opening: 0, evenings: [], records: [] });
  });
  it('writes nothing when nothing changed', () => {
    expect(snapshotWrites(players, new Map(players.map((p) => [playerKey(p.player), stableJson(toSnapshot(p))]))).size).toBe(0);
  });
  it('stableJson ignores key order', () => {
    expect(stableJson({ b: 1, a: [{ d: 1, c: 2 }] })).toBe(stableJson({ a: [{ c: 2, d: 1 }], b: 1 }));
  });
  it('hides today and later evenings from the profile', () => {
    const snap = toSnapshot(players[0]);
    expect(visibleEvenings(snap, '2026-04-30')).toEqual([]);
    expect(visibleEvenings(snap, '2026-05-01')).toHaveLength(1);
  });
  it('kyivToday uses Kyiv time', () => {
    expect(kyivToday(new Date('2026-04-30T22:30:00Z'))).toBe('2026-05-01');
  });
});

describe('snapshot round trip and dayToDoc', () => {
  const run = (o: Partial<Parameters<typeof buildLedger>[0]> = {}) => buildLedger({ games, cfg: eveCfg, days: [day], records: [], auto: new Map(), ...o });
  const rec = (id: string, date: string) => ({ id, player: 'Скай', amount: 10, date, note: '', byEmail: 'a@x' });
  it('snapshotFromDoc gives back exactly what was written', () => {
    const { players } = run({ records: [rec('b', '2026-05-02')] });
    for (const l of players) {
      const s = toSnapshot(l);
      expect(stableJson(snapshotFromDoc({ ...s, updatedAt: 'x', updatedBy: 'u', updatedByEmail: 'e' }))).toBe(stableJson(s));
    }
    expect(players.some((l) => l.evenings.some((e) => e.free))).toBe(true); // covers the optional field
  });
  it('toSnapshot keeps a record\'s method', () => {
    const recs = [{ ...rec('a', '2026-05-01'), method: 'cash' as const }, rec('b', '2026-05-02')];
    const l = run({ records: recs }).players.find((p) => p.player === 'Скай')!;
    const s = toSnapshot(l);
    expect(s.records[0]).toEqual({ date: '2026-05-01', amount: 10, note: '', method: 'cash' });
    expect('method' in s.records[1]).toBe(false);
    expect(stableJson(snapshotFromDoc({ ...s, updatedAt: 'x' }))).toBe(stableJson(s));
    expect(snapshotFromDoc({ records: [{ date: 'd', amount: 1, note: '', method: 'btc' }] }).records[0]).toEqual({ date: 'd', amount: 1, note: '' });
  });
  it('snapshot records do not depend on query order', () => {
    const a = [rec('a', '2026-05-02'), rec('b', '2026-05-02'), rec('c', '2026-05-01')];
    const snap = (rs: typeof a) => stableJson(toSnapshot(run({ records: rs }).players.find((p) => p.player === 'Скай')!));
    expect(snap(a)).toBe(snap([...a].reverse()));
    expect(toSnapshot(run({ records: a }).players.find((p) => p.player === 'Скай')!).records.map((r) => r.date)).toEqual(['2026-05-01', '2026-05-02', '2026-05-02']);
  });
  it('dayToDoc freezes status and due of every row', () => {
    const view = run().days[0];
    const doc = dayToDoc(view, {}, { eventType: null, organizer: 'Серпень' });
    expect(Object.keys(doc.marks)).toHaveLength(view.rows.length);
    for (const r of view.rows) expect(doc.marks[r.player]).toMatchObject({ status: r.charge.status, due: r.charge.amount, games: r.games });
    expect(doc).toMatchObject({ date: view.date, eventType: null, organizer: 'Серпень' });
    expect('eventPrice' in doc).toBe(false);
    expect(dayToDoc(view, {}, { eventType: 'marathon', eventPrice: 300, organizer: '' })).toMatchObject({ eventType: 'marathon', eventPrice: 300 });
  });
  it('dayToDoc leaves no undefined values (Firestore rejects them)', () => {
    const view = run().days[0];
    const edits = { Скай: { card: undefined, cash: 150, free: undefined, receiver: 'Луна' } };
    const doc = dayToDoc(view, edits, { eventType: null, eventPrice: undefined, organizer: '' });
    expect(Object.keys(doc.marks['Скай']).sort()).toEqual(['cash', 'due', 'games', 'receiver', 'status']);
    for (const m of Object.values(doc.marks)) expect(Object.values(m)).not.toContain(undefined);
    expect(Object.values(doc)).not.toContain(undefined);
  });
  it('recompute: edits without status/due get the current rules, then freeze', () => {
    const frozen = { ...day, marks: { ...day.marks, Ростішка: { due: 100, status: 'С/Ш', card: 50 } } };
    const old = run({ days: [frozen] }).days[0];
    expect(old.rows.find((r) => r.player === 'Ростішка')!.charge.amount).toBe(100);
    const edits = { Ростішка: { card: 50 } };
    const view = run({ days: [{ ...frozen, marks: { ...frozen.marks, ...edits } }] }).days[0];
    const doc = dayToDoc(view, edits, { eventType: null, organizer: 'Серпень' });
    const m = doc.marks['Ростішка'];
    expect(m.card).toBe(50);
    expect(m.due).toBe(view.rows.find((r) => r.player === 'Ростішка')!.charge.amount);
    expect(m.due).not.toBe(100);
  });
});

describe('carryFrozen', () => {
  const prev = { card: 100, status: 'С/Ш', due: 100 };
  const keep = { headChanged: false, recompute: false };
  it('an unchanged row keeps status and due', () => {
    expect(carryFrozen(prev, { card: 100 }, keep)).toEqual({ card: 100, status: 'С/Ш', due: 100 });
  });
  it('the frozen game count goes with the due', () => {
    const p = { ...prev, games: 1 };
    expect(carryFrozen(p, { card: 100 }, keep)).toEqual({ card: 100, status: 'С/Ш', due: 100, games: 1 });
    expect(carryFrozen(p, { card: 100 }, { headChanged: true, recompute: false })).toEqual({ card: 100, status: 'С/Ш' });
    expect(carryFrozen(p, { card: 100 }, { headChanged: false, recompute: true })).toEqual({ card: 100 });
    expect(carryFrozen(p, { russian: true }, keep)).toEqual({ russian: true, status: 'С/Ш' });
  });
  it('a cleared or changed custom amount drops the due, keeps the status', () => {
    expect(carryFrozen({ amount: 0, status: 'Повна', due: 0 }, {}, keep)).toEqual({ status: 'Повна' });
    expect(carryFrozen({ amount: 0, status: 'Повна', due: 0 }, { amount: 70 }, keep)).toEqual({ amount: 70, status: 'Повна' });
  });
  it('a type or price change keeps the status, drops the due', () => {
    expect(carryFrozen(prev, { card: 100 }, { headChanged: true, recompute: false })).toEqual({ card: 100, status: 'С/Ш' });
  });
  it('toggling ×2 drops the due, keeps the status', () => {
    expect(carryFrozen(prev, { russian: true }, keep)).toEqual({ russian: true, status: 'С/Ш' });
  });
  it('recompute strips both, but keeps a status picked by hand', () => {
    expect(carryFrozen(prev, { card: 100 }, { headChanged: false, recompute: true })).toEqual({ card: 100 });
    expect(carryFrozen(prev, { status: 'Військовий' }, { headChanged: false, recompute: true })).toEqual({ status: 'Військовий' });
    expect(carryFrozen(prev, { status: 'Військовий' }, keep)).toEqual({ status: 'Військовий' });
  });
  it('a row with no stored mark gets nothing frozen', () => {
    expect(carryFrozen(undefined, { cash: 50 }, keep)).toEqual({ cash: 50 });
  });
});

describe('parseOpening', () => {
  it('parses tab/space separated balances', () => {
    const res = nameResolver([{ name: 'Фрау', nicknames: ['Фраучка'] }]);
    expect(parseOpening('Braun\t2 200,50\r\nХтось\t100\nФраучка  300\nA\t0', res, new Set(['Braun', 'Фрау', 'A'])))
      .toEqual({ balances: { Braun: 2200.5, Фрау: 300 }, unknown: ['Хтось'], invalid: [] });
  });
  it('lists lines it cannot read instead of dropping them', () => {
    const r = parseOpening('Braun\t1,000.50\nПросто так\nA\t100\n\n', (x) => x, new Set(['Braun', 'A']));
    expect(r.invalid).toEqual(['Braun\t1,000.50', 'Просто так']);
    expect(r.balances).toEqual({ A: 100 });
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

describe('cutover and receivers', () => {
  it('snapshots go out only once the ledger has a start date', () => {
    expect(snapshotsEnabled({ ...DEFAULT_CONFIG, fromDate: '' })).toBe(false);
    expect(snapshotsEnabled({ ...DEFAULT_CONFIG, fromDate: '2026-12-01' })).toBe(true);
  });
  it('a row with money stores its receiver, even the organizer; a row without money stores none', () => {
    expect(markReceiver('Луна', 'Луна', { cash: 150 })).toBe('Луна');
    expect(markReceiver('Скай', 'Луна', { card: 100 })).toBe('Скай');
    expect(markReceiver('', 'Луна', { cash: 50 })).toBe('Луна');
    expect(markReceiver('', '', { cash: 50 })).toBeUndefined();
    expect(markReceiver('Скай', 'Луна', {})).toBeUndefined();
    expect(markReceiver('Скай', 'Луна', { cash: 0, card: 0 })).toBeUndefined();
  });
});

describe('withSeries', () => {
  it('adds /host/ marathons and series; a club tournament on the date wins', () => {
    const auto = withSeries(new Map([['2026-12-05', 'minicap' as const]]),
      [{ type: 'marathon', date: '2026-12-19' }, { type: 'series', date: '2026-12-05' }, { type: 'x', date: '2026-12-20' }, { type: 'series' }]);
    expect([...auto]).toEqual([['2026-12-05', 'minicap'], ['2026-12-19', 'marathon']]);
  });
});
