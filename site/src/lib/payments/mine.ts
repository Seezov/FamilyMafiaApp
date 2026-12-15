// «Мої борги» on /account/: the player's own playerDebts snapshot (written by /payments/). Every text is escaped.
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { esc } from '../appeals/render';
import { EVENT_TYPES, snapshotFromDoc, visibleEvenings, type DebtSnapshot, type Evening } from './payments';
import { dayTitle } from './render';

/** The player's snapshot, or null when there is none or the rules deny it (no approved claim for this key). */
export async function loadMyDebts(key: string): Promise<DebtSnapshot | null> {
  try {
    const s = await getDoc(doc(db, 'playerDebts', key));
    return s.exists() ? snapshotFromDoc(s.data()) : null;
  } catch (e) {
    if ((e as { code?: string }).code === 'permission-denied') return null;
    throw e;
  }
}

const fmt = (n: number) => String(Math.round(n * 100) / 100);
const cell = (n: number, cls = '') => (n ? `<td class="num${cls}">${fmt(n)}</td>` : '<td class="num muted">–</td>');
const dash = '<span class="muted">–</span>';

const paidHow = (e: Evening) => [
  e.cash ? `готівка ${fmt(e.cash)}` : '', e.card ? `карта ${fmt(e.card)}` : '', e.subscription ? 'абонемент' : '', e.free ? `безкоштовно: ${e.free}` : '',
].filter(Boolean).join(', ');

export function myDebtsHtml(s: DebtSnapshot, today: string): string {
  // Evenings dated today or later are hidden, so their unpaid sum is not part of the debt shown.
  const hidden = s.evenings.filter((e) => e.date >= today).reduce((t, e) => t + e.unpaid, 0);
  const debt = s.debt - hidden;
  const owes = debt > 0;
  const tile = `<div class="fin-kpi${owes ? ' t-city' : ''}"><div class="label">Мій борг</div>
    <div class="display value">${owes ? `${fmt(debt)} ₴` : 'Боргів немає'}</div></div>`;
  const rows: string[] = [];
  if (s.opening) rows.push(`<tr><td colspan="2">Борг на початок</td><td class="num muted">–</td><td class="num muted">–</td>${cell(s.opening, s.opening > 0 ? ' neg' : ' pos')}</tr>`);
  for (const e of [...visibleEvenings(s, today)].sort((a, b) => b.date.localeCompare(a.date))) {
    const how = paidHow(e);
    const kind = e.eventType ? EVENT_TYPES[e.eventType] : 'Звичайний';
    rows.push(`<tr><td>${dayTitle(e.date)}</td><td>${kind} · ${e.games} гр.</td>${cell(e.due)}<td>${how ? esc(how) : dash}</td>${cell(e.unpaid, e.unpaid > 0 ? ' neg' : '')}</tr>`);
  }
  for (const r of [...s.records].sort((a, b) => b.date.localeCompare(a.date))) {
    const how = r.method === 'cash' ? 'готівка ' : r.method === 'card' ? 'карта ' : '';
    rows.push(`<tr><td colspan="2">Оплата боргу ${esc(r.date ? dayTitle(r.date) : '')}${r.note ? ` <span class="muted">${esc(r.note)}</span>` : ''}</td>`
      + `<td class="num muted">–</td><td class="num pos">${how}${fmt(r.amount)}</td><td class="num muted">–</td></tr>`);
  }
  const table = rows.length
    ? `<div class="fin-scroll"><table class="fin-table"><thead><tr><th>Дата</th><th>Вечір</th><th class="num">До сплати</th><th>Сплачено</th><th class="num">Не сплачено</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`
    : '<p class="muted">Вечорів ще немає.</p>';
  return `<div class="fin-kpis">${tile}</div>${table}`;
}
