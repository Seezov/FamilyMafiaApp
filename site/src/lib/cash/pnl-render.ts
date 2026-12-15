// HTML for /payments/pnl/: a «category × month» table like the treasurer sheet's P&L tab.
import { esc } from '../appeals/render';
import { monthName } from './render';
import type { PnlRow, PnlView } from './pnl';

const fmt = (n: number) => String(Math.round(n * 100) / 100);

export function pnlTable(v: PnlView): string {
  const cell = (x: number | undefined, sign = false) => (!x
    ? '<td class="num muted">–</td>'
    : `<td class="num${sign ? (x < 0 ? ' neg' : ' pos') : ''}">${fmt(x)}</td>`);
  const line = (r: PnlRow, cls = '', sign = false) =>
    `<tr${cls ? ` class="${cls}"` : ''}><td>${esc(r.name)}</td>${v.months.map((m) => cell(r.byMonth[m], sign)).join('')}${cell(r.total, sign)}</tr>`;
  const section = (title: string) => `<tr class="pnl-section"><td colspan="${v.months.length + 2}">${title}</td></tr>`;
  const head = `<thead><tr><th>Стаття</th>${v.months.map((m) => `<th class="num">${monthName(m)}</th>`).join('')}<th class="num">Разом</th></tr></thead>`;
  const body = [
    section('Доходи'), ...v.income.map((r) => line(r)), line(v.incomeTotal, 'pnl-total'),
    section('Витрати'), ...(v.expense.length ? v.expense.map((r) => line(r)) : []), line(v.expenseTotal, 'pnl-total'),
    line(v.result, 'pnl-total result', true),
    section('Недоотриманий дохід (безкоштовні ігри, не входить у результат)'), line(v.freePlayers), line(v.freeOrganizers),
    section('Довідково'), line(v.orgPayRef, 'ref'),
  ].join('');
  return `<div class="fin-scroll"><table class="fin-table pnl">${head}<tbody>${body}</tbody></table></div>`;
}

export function pnlNote(v: PnlView, fromDate: string): string {
  if (!fromDate) return '<p class="msg-warn">Задай дату початку на сторінці Вечори (налаштування, «Рахувати з дати») — з неї рахується P&amp;L.</p>';
  return `<p class="hint">Вечори — готівка й карта збережених вечорів за місяцем вечора; погашення боргів — з вказаним способом оплати;
    інші статті — з «Руху коштів». Переміщення не враховуються. «Оплата оргу (розрахунок)» — для довідки: у витрати йде лише внесена вручну.</p>
    ${v.unsavedEvenings ? `<p class="msg-warn">Не збережено вечорів: ${v.unsavedEvenings} — їх ще немає в P&amp;L.</p>` : ''}`;
}
