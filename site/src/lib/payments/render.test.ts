import { describe, expect, it } from 'vitest';
import { buildLedger, DEFAULT_CONFIG, DEFAULT_STATUSES, type DayDoc } from './payments';
import { configForm, dayBlock, dayTitle, debtTable, kpis } from './render';
import { cfg, day, games } from './fixtures/2026-04-30';
import type { SubsView } from '../subs/subs';

const run = (days: DayDoc[] = [day], g = games) => buildLedger({ games: g, cfg, days, records: [], auto: new Map() });
const opts = { open: true, organizers: ['Серпень', 'Луна'], statuses: ['Повна', ...Object.keys(DEFAULT_STATUSES)] };

describe('dayBlock', () => {
  it('shows the 30.04 sheet block', () => {
    const html = dayBlock(run().days[0], opts);
    expect(html).toContain('>1400<');
    expect(html).toContain('>950<');
    expect(html).toContain('оргу 230');
    expect(html).toContain('11 + 1 гравців');
    expect(html).toContain('розрахований');
    expect(html).toContain('Зберегти');
    expect(html).toContain('Перерахувати');
  });
  it('an underpaid player makes the evening «борги 1» with a red unpaid cell', () => {
    const html = dayBlock(run([{ ...day, marks: { ...day.marks, Скай: { card: 100 } } }]).days[0], opts);
    expect(html).toContain('борги 1');
    expect(html).toMatch(/class="num neg">50</);
  });
  it('a closed block shows the header only', () => {
    const html = dayBlock(run().days[0], { ...opts, open: false });
    expect(html).toContain('оргу 230');
    expect(html).not.toContain('<table');
  });
  it('an unsaved evening has no receiver and an empty organizer choice', () => {
    const html = dayBlock(run([]).days[0], opts);
    expect(html).toContain('<option value="" selected>–</option>');
    expect(html).toContain('не збережено');
  });
  it('offers «Безкоштовно: суддя» to a host who also played', () => {
    const g = games.map((x, i) => (i < 3 ? { ...x, host: 'Флекс' } : x));
    const html = dayBlock(run([day], g).days[0], opts);
    expect(html).toMatch(/data-act="judge-free" data-date="2026-04-30" data-p="Флекс" disabled/); // Флекс is already free
    expect(html).toContain('Флекс: суддя 3 з 4 ігор');
    const sky = dayBlock(run([day], games.map((x, i) => (i < 3 ? { ...x, host: 'Скай' } : x))).days[0], opts);
    expect(sky).toMatch(/data-p="Скай">Безкоштовно: суддя/);
    expect(dayBlock(run().days[0], opts)).not.toContain('judge-free'); // Луна hosted but did not play
  });
  it('escapes user text', () => {
    const g = games.map((x) => ({ ...x, players: [...x.players, '<b>X</b>'] }));
    const v = run([{ ...day, marks: { ...day.marks, '<b>X</b>': { free: 'a "b"' } } }], g);
    const html = dayBlock(v.days[0], opts) + debtTable(v.players, { onlyDebtors: false, open: '<b>X</b>', paying: '<b>X</b>', today: '2026-05-01', debtFor: '<b>X</b>', roster: ['<b>X</b>'] });
    expect(html).not.toContain('<b>X');
    expect(html).toContain('&lt;b&gt;X&lt;/b&gt;');
    expect(html).toContain('a &quot;b&quot;');
  });
});

describe('debtTable', () => {
  const l = buildLedger({
    games, cfg: { ...cfg, opening: { Braun: 300 } }, days: [{ ...day, marks: { ...day.marks, Скай: { card: 100 } } }],
    records: [
      { id: 'r1', player: 'Braun', amount: 50, date: '2026-05-01', note: 'перша', byEmail: 'a@x' },
      { id: 'r2', player: 'Braun', amount: 70, date: '2026-05-03', note: 'друга', byEmail: 'a@x' },
    ],
    auto: new Map(),
  });
  const o = { onlyDebtors: true, open: null, paying: null, today: '2026-05-04', debtFor: null, roster: ['Braun', 'Скай', 'Новий'] };
  const rowsOf = (html: string) => html.split('<tbody>')[1].split(/(?=<tr)/).filter((r) => r.startsWith('<tr>'));
  it('every debtor row has «Оплата» and «+ Борг»', () => {
    const rows = rowsOf(debtTable(l.players, o));
    expect(rows.length).toBeGreaterThan(1);
    for (const r of rows) {
      expect(r).toMatch(/data-act="pay" data-p="[^"]+">Оплата</);
      expect(r).toMatch(/data-act="debt" data-p="[^"]+">\+ Борг</);
      expect(r).toContain('<td><div class="fin-acts">');
    }
  });
  it('the pay form asks for cash or card, nothing preselected', () => {
    const form = debtTable(l.players, { ...o, open: 'Braun', paying: 'Braun' }).match(/<form class="fin-pay"[\s\S]*?<\/form>/)![0];
    const radios = form.match(/<input[^>]*name="method"[^>]*>/g)!;
    expect(radios).toHaveLength(2);
    expect(radios[0]).toContain('value="cash"');
    expect(radios[1]).toContain('value="card"');
    for (const r of radios) { expect(r).toContain('type="radio"'); expect(r).toContain('required'); expect(r).not.toContain('checked'); }
  });
  it('a record without a method offers to set it; one with a method shows it', () => {
    const m = buildLedger({
      games, cfg: { ...cfg, opening: { Braun: 300 } }, days: [day], auto: new Map(),
      records: [{ id: 'r1', player: 'Braun', amount: 50, date: '2026-05-01', note: '', byEmail: 'a@x' },
        { id: 'r2', player: 'Braun', amount: 70, date: '2026-05-03', note: '', byEmail: 'a@x', method: 'card' }],
    });
    const html = debtTable(m.players, { ...o, open: 'Braun' });
    const set = [...html.matchAll(/data-act="set-method" data-id="([^"]+)" data-method="([^"]+)"/g)].map((x) => [x[1], x[2]]);
    expect(set).toEqual([['r1', 'cash'], ['r1', 'card']]);
    expect(html).toMatch(/>карта</);
  });
  it('«+ Борг» form holds the current opening; a form for any roster name sits above the table', () => {
    const html = debtTable(l.players, { ...o, debtFor: 'Braun' });
    expect(html).toMatch(/<form class="fin-debt" data-p="Braun">[\s\S]*?name="amount"[^>]*value="300"/);
    expect(html.startsWith('<form class="fin-debt-new"')).toBe(true);
    const add = html.match(/<form class="fin-debt-new"[\s\S]*?<\/form>/)![0];
    expect(add).toMatch(/name="player"[^>]*list="fin-roster"/);
    expect(add).toContain('name="amount"');
    expect([...html.matchAll(/<option value="([^"]+)">/g)].map((x) => x[1])).toEqual(['Braun', 'Скай', 'Новий']);
  });
  it('lists debtors only when asked, with the old-debt payments newest first', () => {
    const html = debtTable(l.players, { ...o, onlyDebtors: true, open: 'Braun', paying: 'Braun' });
    expect(html).toContain('>Скай<');
    expect(html).not.toContain('>Фрау<');
    expect(html.indexOf('друга')).toBeLessThan(html.indexOf('перша'));
    expect(html).toContain('Оплата старого боргу');
    expect(html).toContain('value="180"');
  });
});

describe('kpis and config', () => {
  it('shows the club debt tile', () => {
    const html = kpis(run([{ ...day, marks: { ...day.marks, Скай: { cash: 100, receiver: 'Луна' } } }]), '2026-04');
    expect(html).toContain('Борг клубу');
    expect(html).toContain('50 ₴');
    expect(html).toContain('Не сплачено за квітень');
    expect(html).toContain('Луна 100');
  });
  it('renders the settings form', () => {
    const html = configForm({ ...DEFAULT_CONFIG, statuses: { Фрау: 'С/Ш' }, opening: { Braun: 200 } }, ['Фрау', 'Braun']);
    expect(html).toContain('name="wd6" type="number" min="0" step="1" value="200"');
    expect(html).toContain('Фрау\tС/Ш');
    expect(html).toContain('Braun\t200');
    expect(html).toContain('Сальдо на початок');
  });
  it('labels days', () => {
    expect(dayTitle('2026-12-05')).toBe('Сб, 05.12.2026');
  });
});

describe('dayBlock: subscriptions and the bank', () => {
  const subsView = (unbacked: SubsView['unbacked'] = []): SubsView => ({
    subs: [], grants: [], unbacked,
    status: new Map([['Скай', { subLeft: 6, bankLeft: 0 }], ['Флекс', { subLeft: null, bankLeft: 2 }], ['Луна', { subLeft: null, bankLeft: 0 }]]),
  });
  const rowOf = (html: string, p: string) => html.split('<tr data-p=').find((r) => r.startsWith(`"${p}"`)) ?? '';

  it('shows what a player has left and offers «З банку»', () => {
    const html = dayBlock(run().days[0], { ...opts, subs: subsView() });
    expect(rowOf(html, 'Скай')).toContain('абонемент: лишилось 6');
    expect(rowOf(html, 'Флекс')).toContain('банк: 2');
    expect(rowOf(html, 'Флекс')).toMatch(/data-act="bank-free" data-date="2026-04-30" data-p="Флекс"/);
    expect(rowOf(html, 'Скай')).not.toContain('bank-free');
  });
  it('warns about marks with nothing behind them on this date only', () => {
    const html = dayBlock(run().days[0], { ...opts, subs: subsView([
      { date: '2026-04-30', player: 'Скай', kind: 'sub' }, { date: '2026-04-30', player: 'Флекс', kind: 'bank' },
      { date: '2026-05-01', player: 'Луна', kind: 'sub' },
    ]) });
    expect(html).toContain('⚠ Скай: абонемент не знайдено (немає дійсного на цю дату)');
    expect(html).toContain('⚠ Флекс: у банку немає вечорів на цю дату');
    expect(html).not.toContain('⚠ Луна');
  });
  it('without subscriptions nothing changes', () => {
    expect(dayBlock(run().days[0], opts)).not.toMatch(/абонемент: |банк: |bank-free/);
  });
});
