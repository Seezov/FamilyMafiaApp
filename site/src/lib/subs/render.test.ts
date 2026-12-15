import { describe, expect, it } from 'vitest';
import type { DayView } from '../payments/payments';
import { buildSubs, type FreeGrant, type Subscription } from './subs';
import { grantForm, grantsTable, subForm, subsTable } from './render';

const sub = (extra: Partial<Subscription> = {}): Subscription => ({
  id: 'S1', player: 'Скай', type: 'Стандарт', bought: '2026-12-01', price: 1850, evenings: 17, days: 30, method: 'card',
  receiver: 'Луна', freeze: '', before: 6, note: '', ...extra,
});
const grant = (extra: Partial<FreeGrant> = {}): FreeGrant => ({
  id: 'G1', player: 'Фрау', count: 5, reason: 'Переплата', given: '2026-12-01', until: '2026-12-31', ...extra,
});
const view = (subs: Subscription[], grants: FreeGrant[] = [], today = '2026-12-15') =>
  buildSubs({ subs, grants, days: [] as DayView[], today });

describe('subsTable', () => {
  it('shows the term, played and left; expired ones go under a fold', () => {
    const html = subsTable(view([sub(), sub({ id: 'S2', player: 'Мідас', bought: '2026-10-01' })]));
    const [live, old] = html.split('<details');
    expect(live).toContain('Скай');
    expect(live).toContain('до 31.12.2026');
    expect(live).toContain('зіграно 6 з 17');
    expect(live).toMatch(/лишилось <b>11<\/b>/);
    expect(live).toMatch(/data-act="sub-edit" data-id="S1"/);
    expect(live).not.toContain('Мідас');
    expect(old).toContain('Мідас');
    expect(old).toContain('Не дійсний');
  });
  it('shows a freeze and escapes text', () => {
    const html = subsTable(view([sub({ player: '<b>X</b>', note: 'a "b"', freeze: '2026-12-10' })]));
    expect(html).toContain('&lt;b&gt;X&lt;/b&gt;');
    expect(html).toContain('a &quot;b&quot;');
    expect(html).toContain('заморожено 10.12–17.12');
  });
  it('says when there are none', () => {
    expect(subsTable(view([]))).toContain('Абонементів ще немає.');
  });
});

describe('subForm', () => {
  it('offers the types with their numbers and a cash/card choice', () => {
    const html = subForm({ roster: ['Скай'], orgs: ['Луна'], today: '2026-12-15' });
    expect(html).toMatch(/<option value="Безлімітний" data-price="2000" data-evenings="21" data-days="37">/);
    expect(html).toMatch(/name="method" value="cash" required/);
    expect(html).toContain('value="2026-12-15"');
    expect(html).not.toContain('data-id=');
  });
  it('fills an existing subscription', () => {
    const html = subForm({ sub: sub({ method: 'cash', freeze: '2026-12-10' }), roster: [], orgs: ['Луна'], today: '2026-12-15' });
    expect(html).toContain('data-id="S1"');
    expect(html).toMatch(/value="Стандарт"[^>]*selected/);
    expect(html).toMatch(/value="cash" required checked/);
    expect(html).toContain('name="freeze" type="date" value="2026-12-10"');
    expect(html).toMatch(/value="Луна" selected/);
  });
});

describe('grants', () => {
  it('lists grants with what is left', () => {
    const html = grantsTable(view([], [grant(), grant({ id: 'G2', player: 'Хоттабич', until: '2025-12-31' })]));
    const [live, old] = html.split('<details');
    expect(live).toContain('Фрау');
    expect(live).toMatch(/лишилось <b>5<\/b> з 5/);
    expect(live).toContain('Переплата');
    expect(old).toContain('Хоттабич');
  });
  it('form fills a grant', () => {
    expect(grantForm({ grant: grant(), roster: [], today: '2026-12-15' })).toMatch(/data-id="G1"[\s\S]*name="count"[^>]*value="5"/);
    expect(grantForm({ roster: [], today: '2026-12-15' })).toContain('name="given" type="date" required value="2026-12-15"');
  });
});
