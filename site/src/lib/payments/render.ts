// HTML for /payments/ («Фінанси»). Every name, note and reason is escaped. Tables show bare numbers (zero/empty = muted «–»);
// only the headline tiles carry «₴».
import type { SubsView } from '../subs/subs';
import { esc } from '../appeals/render';
import { EVENT_TYPES, FULL, type DayView, type EventType, type Mark, type PaymentsConfig, type PlayerLedger, type buildLedger } from './payments';

export const uah = (n: number) => `${Math.round(n * 100) / 100} ₴`;
const fmt = (n: number) => String(Math.round(n * 100) / 100);
/** A money cell: bare number, «–» for zero; tone 'unpaid' paints debt red and credit green. */
const cell = (n: number, tone: 'unpaid' | 'paid' | '' = '') => {
  if (!n) return '<td class="num muted">–</td>';
  const cls = tone === 'unpaid' ? (n > 0 ? ' neg' : ' pos') : tone === 'paid' ? ' pos' : '';
  return `<td class="num${cls}">${fmt(n)}</td>`;
};

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
const MONTHS = ['січень', 'лютий', 'березень', 'квітень', 'травень', 'червень', 'липень', 'серпень', 'вересень', 'жовтень', 'листопад', 'грудень'];

export function dayTitle(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7;
  return `${WEEKDAYS[wd - 1]}, ${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`;
}

const gamesWord = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'гра' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'гри' : 'ігор');

const kpi = (label: string, value: string, o: { tone?: 'city'; note?: string } = {}) =>
  `<div class="fin-kpi${o.tone ? ` t-${o.tone}` : ''}"><div class="label">${esc(label)}</div><div class="display value">${esc(value)}</div>${o.note ? `<div class="note">${esc(o.note)}</div>` : ''}</div>`;

/** Headline tiles: club debt, unpaid in [month] (YYYY-MM), cash on hand per receiver in [month]. */
export function kpis(l: ReturnType<typeof buildLedger>, month: string): string {
  const debt = l.players.reduce((s, p) => s + Math.max(p.debt, 0), 0);
  const debtors = l.players.filter((p) => p.debt > 0).length;
  const days = l.days.filter((d) => d.date.startsWith(month));
  const unpaid = days.reduce((s, d) => s + d.rows.reduce((t, r) => t + Math.max(r.pay.unpaid, 0), 0), 0);
  const cash: Record<string, number> = {};
  for (const d of days) for (const [who, n] of Object.entries(d.cashByReceiver)) cash[who || '–'] = (cash[who || '–'] ?? 0) + n;
  const total = Object.values(cash).reduce((s, n) => s + n, 0);
  const monthName = MONTHS[Number(month.slice(5, 7)) - 1] ?? month;
  return kpi('Борг клубу', uah(debt), { tone: 'city', note: `${debtors} боржників` })
    + kpi(`Не сплачено за ${monthName}`, uah(unpaid), { note: `${days.length} вечорів` })
    + kpi('Готівка на руках', uah(total), {
      note: Object.entries(cash).sort((a, b) => b[1] - a[1]).map(([who, n]) => `${who} ${fmt(n)}`).join(' · ') || `за ${monthName}`,
    });
}

const typeTag = (t: EventType | null) => (t ? `<span class="fin-tag t-${t}">${EVENT_TYPES[t]}</span>` : '<span class="fin-tag">Звичайний</span>');

const options = (values: string[], selected: string, empty?: string) =>
  (empty !== undefined ? `<option value=""${selected === '' ? ' selected' : ''}>${esc(empty)}</option>` : '')
  + values.map((v) => `<option value="${esc(v)}"${v === selected ? ' selected' : ''}>${esc(v)}</option>`).join('');

/** [list] plus [extra] names not in it (a past organizer or receiver must stay selectable). */
const withExtra = (list: string[], ...extra: string[]) => [...new Set([...list, ...extra.filter(Boolean)])];

const numInput = (name: string, v: number | undefined, label: string, placeholder = '') =>
  `<input name="${name}" type="number" min="0" step="1" inputmode="numeric" value="${v ?? ''}" placeholder="${esc(placeholder)}" aria-label="${esc(label)}">`;

/** One evening as in the treasurer's sheet: header, judge hints, the payment table (inputs when open) and totals. */
/** subs: what each player has on subscription / in the bank, and the marks with nothing behind them (/payments/subs/). */
export function dayBlock(d: DayView, o: { open: boolean; organizers: string[]; statuses: string[]; subs?: SubsView }): string {
  const debtors = d.rows.filter((r) => r.pay.unpaid > 0).length;
  const state = debtors ? `<span class="fin-state neg">борги ${debtors}</span>` : '<span class="fin-state pos">розрахований</span>';
  const orgs = withExtra(o.organizers, d.organizer, ...d.rows.map((r) => r.receiver));
  const head = `<header class="fin-day-head">
      <button type="button" class="fin-toggle" data-act="toggle-day" data-date="${d.date}" aria-expanded="${o.open}">
        <span class="fin-caret" aria-hidden="true">${o.open ? '▾' : '▸'}</span> <b>${dayTitle(d.date)}</b></button>
      ${typeTag(d.eventType)}
      ${o.open ? `<label class="fin-inline">Тип <select name="eventType">
          <option value=""${d.override === null ? ' selected' : ''}>Авто: ${d.auto ? EVENT_TYPES[d.auto] : 'звичайний'}</option>
          <option value="none"${d.override === 'none' ? ' selected' : ''}>Звичайний</option>
          ${Object.entries(EVENT_TYPES).map(([k, v]) => `<option value="${k}"${d.override === k ? ' selected' : ''}>${v}</option>`).join('')}
        </select></label>` : ''}
      ${o.open && d.eventType ? `<label class="fin-inline">Ціна ${numInput('eventPrice', d.eventPrice, 'Ціна вечора', 'з налаштувань')}</label>` : ''}
      ${o.open ? `<label class="fin-inline">Організатор <select name="organizer">${options(orgs, d.organizer, '–')}</select></label>`
        : `<span>Орг: ${d.organizer ? esc(d.organizer) : '–'}</span>`}
      <span class="muted">${d.org.multi} + ${d.org.single} гравців</span>
      <span class="muted">оргу ${fmt(d.org.amount)}</span>
      ${state}
      ${d.saved ? '' : '<span class="fin-state muted">не збережено</span>'}
    </header>`;
  if (!o.open) return `<form class="fin-day box" data-date="${d.date}">${head}</form>`;

  const players = new Set(d.rows.map((r) => r.player));
  const hints = d.hints.filter((h) => players.has(h.host)).map((h) => {
    const row = d.rows.find((r) => r.player === h.host)!;
    return `<p class="fin-hint">${esc(h.host)}: суддя ${h.hosted} з ${h.total} ігор — безкоштовний вечір?
      <button type="button" class="btn sm" data-act="judge-free" data-date="${d.date}" data-p="${esc(h.host)}"${row.pay.free ? ' disabled' : ''}>Безкоштовно: суддя</button></p>`;
  }).join('');
  const warnings = [...new Set(d.rows.map((r) => r.charge.warning).filter((w): w is string => !!w))]
    .map((w) => `<p class="fin-hint warn">⚠ ${esc(w)}</p>`).join('')
    + (o.subs?.unbacked ?? []).filter((u) => u.date === d.date && players.has(u.player)).map((u) =>
      `<p class="fin-hint warn">⚠ ${esc(u.player)}: ${u.kind === 'sub' ? 'абонемент не знайдено (немає дійсного на цю дату)' : 'у банку немає вечорів на цю дату'}</p>`).join('');

  const subsNote = (p: string) => {
    const st = o.subs?.status.get(p);
    if (!st) return '';
    const sub = st.subLeft !== null ? `<span class="fin-subs">абонемент: лишилось ${st.subLeft}</span>` : '';
    const bank = st.bankLeft ? `<span class="fin-subs">банк: ${st.bankLeft} <button type="button" class="btn sm" data-act="bank-free" data-date="${d.date}" data-p="${esc(p)}">З банку</button></span>` : '';
    return sub + bank;
  };
  const rows = d.rows.map((r) => {
    const m: Mark = r.mark ?? {};
    const statuses = withExtra(o.statuses, r.charge.status);
    const notes = r.charge.notes.filter((n) => n !== r.charge.status);
    return `<tr data-p="${esc(r.player)}">
      <td>${esc(r.player)}${subsNote(r.player)}</td>
      <td class="num">${r.games}</td>
      <td><select name="status" aria-label="Статус">${options(statuses, r.charge.status)}</select></td>
      <td class="num"><span class="fin-due">${fmt(r.pay.due)}</span>
        ${numInput('amount', m.amount, 'Своя сума', 'своя')}
        <label class="fin-chk" title="Російською ×2"><input type="checkbox" name="russian"${m.russian ? ' checked' : ''}>×2</label>
        ${notes.length ? `<span class="fin-note">${esc(notes.join(', '))}</span>` : ''}</td>
      <td class="num">${numInput('cash', m.cash, 'Готівка')}</td>
      <td class="num">${numInput('card', m.card, 'Карта')}</td>
      <td class="c"><input type="checkbox" name="subscription" aria-label="Абонемент"${m.subscription ? ' checked' : ''}></td>
      <td><input name="free" maxlength="100" value="${esc(m.free ?? '')}" placeholder="причина" aria-label="Безкоштовно: причина"></td>
      ${cell(r.pay.unpaid, 'unpaid')}
      <td><select name="receiver" aria-label="Прийняв">${options(orgs, r.receiver, '–')}</select></td>
    </tr>`;
  }).join('');
  const t = d.totals;
  const cash = Object.entries(d.cashByReceiver).map(([who, n]) => `${who ? esc(who) : '–'} ${fmt(n)}`).join(' · ');
  return `<form class="fin-day box" data-date="${d.date}">${head}${hints}${warnings}
    <div class="fin-scroll"><table class="fin-table">
      <thead><tr><th>Гравець</th><th class="num">Ігор</th><th>Статус</th><th class="num">До сплати</th><th class="num">Готівка</th>
        <th class="num">Карта</th><th class="c">Абон.</th><th>Безкошт.</th><th class="num">Не спл.</th><th>Прийняв</th></tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr><td>Разом</td><td></td><td></td>${cell(t.due)}${cell(t.cash)}${cell(t.card)}${cell(t.subscription)}${cell(t.free)}${cell(t.unpaid, 'unpaid')}<td></td></tr></tfoot>
    </table></div>
    <p class="fin-foot"><span>Дохід <b>${fmt(t.income)}</b></span><span>Готівка: ${cash || '–'}</span></p>
    <div class="fin-actions">
      <button type="submit" class="btn primary">Зберегти</button>
      <button type="button" class="btn" data-act="recompute" data-date="${d.date}" title="Порахувати за поточними цінами і статусами">Перерахувати</button>
    </div>
  </form>`;
}

/** Debts per player; a row opens its evenings, old-debt payments (newest first) and the payment form. */
const METHOD_LABEL = { cash: 'готівка', card: 'карта' } as const;

/** Debtors with «Оплата» / «+ Борг» per row; the name opens the evenings and old-debt repayments. `debtFor` = player whose
 * «+ Борг» form (opening balance) is open; the form above the table sets it for any roster name. */
export function debtTable(players: PlayerLedger[], o: {
  onlyDebtors: boolean; open: string | null; paying: string | null; today: string; debtFor: string | null; roster: string[];
}): string {
  const addForm = `<form class="fin-debt-new">
      <label>Гравець <input name="player" list="fin-roster" required autocomplete="off"></label>
      <label>Борг на початок <input name="amount" type="number" step="any" required></label>
      <button type="submit" class="btn">+ Борг</button>
      <datalist id="fin-roster">${o.roster.map((n) => `<option value="${esc(n)}">`).join('')}</datalist></form>`;
  const shown = o.onlyDebtors ? players.filter((l) => l.debt !== 0) : players;
  const head = '<thead><tr><th>Гравець</th><th class="num">Борг</th><th class="num">Сальдо</th><th class="num">Не сплачено</th><th class="num">Сплачено старого боргу</th><th></th></tr></thead>';
  if (!shown.length) return `${addForm}<p class="muted">${o.onlyDebtors ? 'Боржників немає.' : 'Ще немає вечорів.'}</p>`;
  const body = shown.map((l) => {
    const p = esc(l.player);
    let html = `<tr><td><button type="button" class="fin-link" data-act="open" data-p="${p}" aria-expanded="${o.open === l.player}">${p}</button></td>
      ${cell(l.debt, 'unpaid')}${cell(l.opening)}${cell(l.unpaid, 'unpaid')}${cell(l.paid, 'paid')}
      <td><div class="fin-acts"><button type="button" class="btn sm" data-act="pay" data-p="${p}">Оплата</button><button type="button" class="btn sm" data-act="debt" data-p="${p}">+ Борг</button></div></td></tr>`;
    if (o.debtFor === l.player) {
      html += `<tr class="fin-sub"><td colspan="6"><form class="fin-debt" data-p="${p}">
        <label>Борг ${p} на початок <input name="amount" type="number" step="any" required value="${l.opening}"></label>
        <button type="submit" class="btn primary">Зберегти</button>
        <button type="button" class="btn" data-act="debt-cancel">Скасувати</button>
        <span class="hint">Замінює суму в «Сальдо на початок»; 0 — прибрати.</span></form></td></tr>`;
    }
    if (o.open !== l.player) return html;
    const evenings = [...l.evenings].sort((a, b) => b.date.localeCompare(a.date)).map((e) => {
      const how = [e.cash ? `готівка ${fmt(e.cash)}` : '', e.card ? `карта ${fmt(e.card)}` : '', e.subscription ? 'абонемент' : '', e.free ? `безкоштовно: ${e.free}` : '']
        .filter(Boolean).join(', ');
      return `<tr><td>${dayTitle(e.date)} · ${e.games} ${gamesWord(e.games)}</td>${cell(e.due)}<td>${esc(how) || '<span class="muted">–</span>'}</td>${cell(e.unpaid, 'unpaid')}</tr>`;
    }).join('');
    const records = l.records.map((r) => {
      const id = esc(r.id);
      const method = r.method ? `<span>${METHOD_LABEL[r.method]}</span>`
        : `<span class="msg-warn">як оплачено?</span> <button type="button" class="btn sm" data-act="set-method" data-id="${id}" data-method="cash">Готівка</button>`
          + `<button type="button" class="btn sm" data-act="set-method" data-id="${id}" data-method="card">Карта</button>`;
      return `<tr><td>${esc(r.date)}</td>${cell(r.amount, 'paid')}<td>${method}</td><td>${esc(r.note) || '<span class="muted">–</span>'} <span class="muted">${esc(r.byEmail)}</span></td>
      <td><button type="button" class="btn sm" data-act="del-record" data-id="${id}">Видалити</button></td></tr>`;
    }).join('');
    const form = o.paying === l.player
      ? `<form class="fin-pay" data-p="${p}">
          <label>Сума <input name="amount" type="number" min="1" step="1" required value="${Math.max(l.debt, 0) || ''}"></label>
          <label>Дата <input name="date" type="date" required value="${esc(o.today)}"></label>
          <fieldset class="fin-method"><legend>Як</legend>
            <label><input type="radio" name="method" value="cash" required> Готівка</label>
            <label><input type="radio" name="method" value="card" required> Карта</label></fieldset>
          <label class="grow">Примітка <input name="note" maxlength="200"></label>
          <button type="submit" class="btn primary">Зберегти оплату</button>
          <button type="button" class="btn" data-act="pay-cancel">Скасувати</button></form>`
      : '';
    html += `<tr class="fin-sub"><td colspan="6"><div class="fin-detail">
      <div><h3 class="label">Вечори</h3>${evenings ? `<table class="fin-table compact"><tbody>${evenings}</tbody></table>` : '<p class="muted">–</p>'}</div>
      <div><h3 class="label">Оплата старого боргу</h3>${records ? `<table class="fin-table compact"><tbody>${records}</tbody></table>` : '<p class="muted">–</p>'}${form}</div>
    </div></td></tr>`;
    return html;
  }).join('');
  return `${addForm}<div class="fin-scroll"><table class="fin-table">${head}<tbody>${body}</tbody></table></div>`;
}

const lines = (rec: Record<string, string | number>) => Object.entries(rec).map(([k, v]) => `${k}\t${v}`).join('\n');

/** Settings: prices, organizers, player statuses, start date, opening balances (pasted from «Борги»), Telegram handles. */
export function configForm(c: PaymentsConfig, roster: string[]): string {
  const n = (name: string, v: number | undefined, label: string) =>
    `<label>${esc(label)} <input name="${name}" type="number" min="0" step="1" value="${v ?? ''}"></label>`;
  const tg = Object.entries(c.telegram).map(([p, h]) => `${p} ${h}`).join('\n');
  const statusPrices = Object.entries(c.prices.statuses).filter(([k]) => k !== FULL);
  const known = new Set(roster);
  const strangers = [...new Set([...Object.keys(c.statuses), ...Object.keys(c.opening)])].filter((p) => !known.has(p));
  return `<fieldset><legend>«${FULL}» за днем тижня</legend><div class="fin-fields">
      ${WEEKDAYS.map((w, i) => n(`wd${i + 1}`, c.prices.weekday[String(i + 1)], w)).join('')}</div></fieldset>
    <fieldset><legend>Інші ціни</legend><div class="fin-fields">
      ${n('single', c.prices.single, '1 гра')}${n('orgPerPlayer', c.orgPerPlayer, 'Оргу за гравця')}
      ${Object.entries(EVENT_TYPES).map(([k, v]) => n(`ev-${k}`, c.prices.events[k as EventType], v)).join('')}</div>
      <p class="hint">Особливий вечір з ціною — усі платять її (без знижок); порожньо = звичайні правила.</p></fieldset>
    <div class="fin-cols">
      <label>Статуси і ціни («Статус⇥ціна» у рядку)<textarea name="statusPrices" rows="7">${esc(lines(Object.fromEntries(statusPrices)))}</textarea></label>
      <label>Статуси гравців («Гравець⇥статус»; немає = ${FULL})<textarea name="statuses" rows="7">${esc(lines(c.statuses))}</textarea></label>
      <label>Організатори (по одному в рядку)<textarea name="organizers" rows="7">${esc(c.organizers.join('\n'))}</textarea></label>
      <label>Сальдо на початок (вставте два стовпці з «Борги»: Гравець⇥Сума)<textarea name="opening" rows="7">${esc(lines(c.opening))}</textarea></label>
      <label>Telegram для бота («Ім'я @нік» у рядку)<textarea name="telegram" rows="7">${esc(tg)}</textarea></label>
    </div>
    <label class="fin-from">Рахувати з дати <input name="fromDate" type="date" value="${esc(c.fromDate)}"></label>
    ${strangers.length ? `<p class="msg-warn">Немає в ростері: ${esc(strangers.join(', '))}</p>` : ''}
    <button type="submit" class="btn primary">Зберегти налаштування</button>`;
}
