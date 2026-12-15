// HTML for /payments/cash/. Every stored or typed text goes through esc.
import { esc } from '../appeals/render';
import type { PaymentRecord } from '../payments/payments';
import { monthTotals, type CashConfig, type CashEntry, type CashRow, type CashView, type EntryKind } from './cash';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from './categories';

const fmt = (n: number) => String(Math.round(n * 100) / 100);
const METHOD = { cash: 'Готівка', card: 'Карта' } as const;
const MONTHS = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
export const monthName = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1] ?? m} ${m.slice(0, 4)}`;
const dmy = (d: string) => d.split('-').reverse().join('.');

export function balanceBox(v: CashView): string {
  if (!v.fromDate) return '<p class="msg-warn">Задай дату початку на сторінці Вечори (налаштування, «Рахувати з дати») — з неї рахується залишок.</p>';
  const tile = (label: string, value: number, cls = '') =>
    `<div class="fin-kpi${cls}"><div class="label">${label}</div><div class="display value">${fmt(value)} ₴</div></div>`;
  const check = v.accounts.check === 0
    ? '<span class="cash-check ok">Перевірка: 0 ✓</span>'
    : `<span class="cash-check bad">Перевірка: ${fmt(v.accounts.check)} (карта ${fmt(v.balance.card)} − банки ${fmt(v.accounts.inCard)})</span>`;
  return `<div class="fin-kpis">${tile('Готівка', v.balance.cash)}${tile('Карта', v.balance.card)}${tile('Разом', v.balance.total)}</div>
    <p class="cash-line">Банки в карті: <b>${fmt(v.accounts.inCard)}</b> · ${check}${v.accounts.outside ? ` · Поза картою (банки): <b>${fmt(v.accounts.outside)}</b>` : ''}</p>
    <p class="hint">Від ${dmy(v.fromDate)}: залишок на початок + вечори + погашення боргів + абонементи + доходи − витрати.</p>
    ${v.manualSubs ? `<p class="msg-warn">Ручних записів «Абонементи»: ${v.manualSubs}. Продажі абонементів тепер рахуються самі з вкладки Абонементи — якщо такий продаж там є, видали ручний запис, інакше він порахується двічі.</p>` : ''}
    ${v.unsavedEvenings ? `<p class="msg-warn">Не збережено вечорів: ${v.unsavedEvenings} — їхні гроші ще не в залишку (збережи їх на сторінці Вечори).</p>` : ''}`;
}

export function journal(rows: CashRow[], o: { month: string; months: string[]; editing: string | null }): string {
  const shown = rows.filter((r) => r.date.startsWith(o.month));
  const select = `<label class="cash-month">Місяць <select id="cash-month">${o.months.map((m) =>
    `<option value="${esc(m)}"${m === o.month ? ' selected' : ''}>${monthName(m)}</option>`).join('')}</select></label>`;
  const body = shown.map((r) => {
    const sign = r.kind === 'income' ? '+' : r.kind === 'expense' ? '−' : '';
    const how = r.kind === 'transfer' ? `${METHOD[r.method]} → ${METHOD[r.method === 'cash' ? 'card' : 'cash']}` : METHOD[r.method];
    const cls = [r.auto ? 'auto' : '', r.kind, o.editing === r.id ? 'editing' : ''].filter(Boolean).join(' ');
    const acts = r.auto
      ? '<span class="muted">авто</span>'
      : `<button type="button" class="btn sm" data-act="edit" data-id="${esc(r.id)}">Ред.</button><button type="button" class="btn sm" data-act="del" data-id="${esc(r.id)}">Вид.</button>`;
    return `<tr class="${cls}"><td>${dmy(r.date).slice(0, 5)}</td><td class="num">${sign}${fmt(r.amount)}</td><td>${how}</td>`
      + `<td>${esc(r.category)}</td><td class="cash-note">${esc(r.note) || '<span class="muted">–</span>'}</td><td>${acts}</td></tr>`;
  }).join('');
  const t = monthTotals(rows, o.month);
  const foot = `<tfoot><tr><td colspan="6">Доходи: готівка <b>${fmt(t.income.cash)}</b>, карта <b>${fmt(t.income.card)}</b>
    · Витрати: готівка <b>${fmt(t.expense.cash)}</b>, карта <b>${fmt(t.expense.card)}</b></td></tr></tfoot>`;
  return `${select}<div class="fin-scroll"><table class="fin-table cash-journal"><thead><tr><th>Дата</th><th class="num">Сума</th><th>Готівка / Карта</th><th>Стаття</th><th>Коментар</th><th></th></tr></thead>
    <tbody>${body || '<tr><td colspan="6" class="muted">Записів за цей місяць немає.</td></tr>'}</tbody>${foot}</table></div>`;
}

const TITLES: Record<EntryKind, string> = { income: 'Дохід', expense: 'Витрата', transfer: 'Переміщення готівка ↔ карта' };

export function entryForm(o: { kind: EntryKind; entry?: CashEntry; today: string }): string {
  const e = o.entry;
  const method = e?.method ?? 'cash';
  const radios = (['cash', 'card'] as const).map((m) =>
    `<label><input type="radio" name="method" value="${m}" required${m === method ? ' checked' : ''}> ${METHOD[m]}</label>`).join('');
  const base = o.kind === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  // A category no longer in the list (an old «Абонементи» entry) stays selected, so saving does not move the entry.
  const list = e?.category && !base.includes(e.category) ? [...base, e.category] : base;
  const category = o.kind === 'transfer' ? ''
    : `<label>Стаття <select name="category" required>${list.map((c) =>
      `<option value="${esc(c)}"${c === e?.category ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>`;
  return `<form class="cash-entry" data-kind="${o.kind}"${e ? ` data-id="${esc(e.id)}"` : ''}>
    <h3 class="label">${e ? 'Редагувати: ' : ''}${TITLES[o.kind]}</h3>
    <label>Дата <input name="date" type="date" required value="${esc(e?.date ?? o.today)}"></label>
    <label>Сума <input name="amount" type="number" min="0.01" step="0.01" max="1000000" required value="${e ? e.amount : ''}"></label>
    <fieldset class="fin-method"><legend>${o.kind === 'transfer' ? 'Звідки' : 'Як'}</legend>${radios}</fieldset>
    ${category}
    <label class="grow">Коментар <input name="note" maxlength="200" value="${esc(e?.note ?? '')}"></label>
    <button type="submit" class="btn primary">Зберегти</button>
    <button type="button" class="btn" data-act="entry-cancel">Скасувати</button>
  </form>`;
}

export function cashSettings(c: CashConfig, fromDate: string): string {
  const acc = (name: string, amount: number | '', inCard: boolean) => `<tr class="cash-acc">
      <td><input name="accName" maxlength="60" value="${esc(name)}" placeholder="Назва"></td>
      <td><input name="accAmount" type="number" step="0.01" value="${amount}"></td>
      <td class="c"><input name="accIn" type="checkbox"${inCard ? ' checked' : ''} aria-label="входить у карту"></td></tr>`;
  return `<fieldset><legend>Залишок на початок${fromDate ? ` (${dmy(fromDate)})` : ''}</legend><div class="fin-fields">
      <label>Готівка <input name="openCash" type="number" step="0.01" value="${c.opening.cash}"></label>
      <label>Карта <input name="openCard" type="number" step="0.01" value="${c.opening.card}"></label></div>
      <p class="hint">Дата початку — «Рахувати з дати» на сторінці Вечори.</p></fieldset>
    <fieldset><legend>Банки й банки-скарбнички (вписуєш суми вручну)</legend>
      <table class="fin-table compact"><thead><tr><th>Назва</th><th>Сума</th><th class="c">У карті</th></tr></thead><tbody>
      ${c.accounts.map((a) => acc(a.name, a.amount, a.inCard)).join('')}${acc('', '', false)}</tbody></table>
      <p class="hint">«У карті» — рахунки, що разом мають дорівнювати залишку на карті (перевірка). Порожня назва — рядок видаляється.</p></fieldset>
    <button type="submit" class="btn primary">Зберегти налаштування</button>`;
}

export function noMethodList(records: PaymentRecord[]): string {
  if (!records.length) return '';
  const rows = records.map((r) => `<tr><td>${dmy(r.date)}</td><td>${esc(r.player)}</td><td class="num">${fmt(r.amount)}</td><td>${esc(r.note)}</td>
      <td><button type="button" class="btn sm" data-act="set-method" data-id="${esc(r.id)}" data-method="cash">Готівка</button><button type="button" class="btn sm" data-act="set-method" data-id="${esc(r.id)}" data-method="card">Карта</button></td></tr>`).join('');
  return `<h2 class="h-section fin-h">Без способу оплати</h2>
    <p class="hint">Ці погашення боргу не входять у залишок, поки не вказано, як заплатили.</p>
    <div class="fin-scroll"><table class="fin-table compact"><tbody>${rows}</tbody></table></div>`;
}
