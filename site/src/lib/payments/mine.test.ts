import { describe, expect, it, vi } from 'vitest';
vi.mock('../firebase', () => ({ db: {} }));
import { myDebtsHtml } from './mine';
import type { DebtSnapshot, Evening } from './payments';

const ev = (date: string, extra: Partial<Evening> = {}): Evening => ({
  date, eventType: null, games: 3, due: 150, cash: 0, card: 0, subscription: false, unpaid: 150, notes: [], ...extra,
});
const snap = (extra: Partial<DebtSnapshot> = {}): DebtSnapshot => ({ player: 'А', debt: 150, opening: 0, evenings: [], records: [], ...extra });

describe('myDebtsHtml', () => {
  it('hides an evening dated today, shows yesterday', () => {
    const html = myDebtsHtml(snap({ evenings: [ev('2026-12-12'), ev('2026-12-11')] }), '2026-12-12');
    expect(html).toContain('11.12.2026');
    expect(html).not.toContain('12.12.2026');
  });
  it('debt 0 says there is no debt, debt > 0 is a red tile in hryvnias', () => {
    expect(myDebtsHtml(snap({ debt: 0 }), '2026-12-12')).toContain('Боргів немає');
    const owes = myDebtsHtml(snap({ debt: 250 }), '2026-12-12');
    expect(owes).toContain('t-city');
    expect(owes).toContain('250 ₴');
  });
  it('shows the opening row only when opening is non-zero', () => {
    expect(myDebtsHtml(snap({ opening: 300 }), '2026-12-12')).toContain('Борг на початок');
    expect(myDebtsHtml(snap(), '2026-12-12')).not.toContain('Борг на початок');
  });
  it('escapes the free reason and shows records', () => {
    const html = myDebtsHtml(snap({
      evenings: [ev('2026-12-01', { free: '<b>x</b>', unpaid: 0 })],
      records: [{ date: '2026-12-05', amount: 100, note: '<i>n</i>' }],
    }), '2026-12-12');
    expect(html).toContain('безкоштовно: &lt;b&gt;x&lt;/b&gt;');
    expect(html).not.toContain('<b>x</b>');
    expect(html).toContain('Оплата боргу');
    expect(html).toContain('&lt;i&gt;n&lt;/i&gt;');
  });
  it('shows how a repayment was paid', () => {
    expect(myDebtsHtml(snap({ records: [{ date: '2026-12-05', amount: 100, note: '', method: 'card' }] }), '2026-12-12')).toContain('карта');
    expect(myDebtsHtml(snap({ records: [{ date: '2026-12-05', amount: 100, note: '' }] }), '2026-12-12')).not.toMatch(/карта|готівка/);
  });
  it('leaves the unpaid evening of today out of the tile', () => {
    const only = myDebtsHtml(snap({ debt: 150, evenings: [ev('2026-12-12')] }), '2026-12-12');
    expect(only).toContain('Боргів немає');
    expect(only).not.toContain('150 ₴');
    const both = myDebtsHtml(snap({ debt: 300, evenings: [ev('2026-12-12'), ev('2026-12-01')] }), '2026-12-12');
    expect(both).toContain('150 ₴');
    expect(both).not.toContain('300 ₴');
  });
  it('shows a credit opening as positive, not red', () => {
    expect(myDebtsHtml(snap({ debt: -50, opening: -50 }), '2026-12-12')).toContain('num pos">-50');
  });
});
