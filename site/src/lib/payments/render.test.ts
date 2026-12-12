import { describe, expect, it } from 'vitest';
import { buildLedger, DEFAULT_CONFIG, DEFAULT_STATUSES, type DayDoc } from './payments';
import { configForm, dayBlock, dayTitle, debtTable, kpis } from './render';
import { cfg, day, games } from './fixtures/2026-04-30';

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
    const html = dayBlock(v.days[0], opts) + debtTable(v.players, { onlyDebtors: false, open: '<b>X</b>', paying: '<b>X</b>', today: '2026-05-01' });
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
  it('lists debtors only when asked, with the old-debt payments newest first', () => {
    const html = debtTable(l.players, { onlyDebtors: true, open: 'Braun', paying: 'Braun', today: '2026-05-04' });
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
