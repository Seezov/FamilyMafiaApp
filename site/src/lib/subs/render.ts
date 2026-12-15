// HTML for /payments/subs/. Every stored or typed text goes through esc.
import { esc } from '../appeals/render';
import { SUB_TYPES, type FreeGrant, type GrantView, type Subscription, type SubsView, type SubView } from './subs';

const fmt = (n: number) => String(Math.round(n * 100) / 100);
const dmy = (d: string) => d.split('-').reverse().join('.');
const METHOD = { cash: 'Готівка', card: 'Карта' } as const;
const state = (valid: boolean) => (valid ? '<span class="fin-state pos">Дійсний</span>' : '<span class="fin-state muted">Не дійсний</span>');

/** Valid ones in a table; the rest in a closed fold below it. */
function split<T extends { valid: boolean }>(list: T[], row: (x: T) => string, head: string, empty: string, oldLabel: string): string {
  if (!list.length) return `<p class="muted">${empty}</p>`;
  const table = (xs: T[]) => `<div class="fin-scroll"><table class="fin-table subs-table"><thead>${head}</thead><tbody>${xs.map(row).join('')}</tbody></table></div>`;
  const live = list.filter((x) => x.valid), old = list.filter((x) => !x.valid);
  return (live.length ? table(live) : '<p class="muted">Дійсних немає.</p>')
    + (old.length ? `<details class="subs-old"><summary>${oldLabel} (${old.length})</summary>${table(old)}</details>` : '');
}

export function subsTable(v: SubsView): string {
  const row = (s: SubView) => `<tr>
      <td><b>${esc(s.player)}</b><div class="muted">${esc(s.type)}</div></td>
      <td>${dmy(s.bought)} — до ${dmy(s.end)}${s.freeze ? `<div class="muted">заморожено ${dmy(s.freeze).slice(0, 5)}–${dmy(s.resume).slice(0, 5)}</div>` : ''}</td>
      <td>зіграно ${s.used} з ${s.evenings}<div>лишилось <b>${s.left}</b></div></td>
      <td>${state(s.valid)}</td>
      <td class="num">${fmt(s.price)}<div class="muted">${METHOD[s.method]}${s.receiver ? ` · ${esc(s.receiver)}` : ''}</div></td>
      <td class="cash-note">${esc(s.note) || '<span class="muted">–</span>'}</td>
      <td><button type="button" class="btn sm" data-act="sub-edit" data-id="${esc(s.id)}">Ред.</button><button type="button" class="btn sm" data-act="sub-del" data-id="${esc(s.id)}">Вид.</button></td>
    </tr>`;
  const head = '<tr><th>Гравець</th><th>Строк</th><th>Вечори</th><th>Статус</th><th class="num">Ціна</th><th>Коментар</th><th></th></tr>';
  return split([...v.subs].reverse(), row, head, 'Абонементів ще немає.', 'Завершені');
}

const options = (list: readonly string[], selected: string, empty?: string) =>
  (empty !== undefined ? `<option value="">${empty}</option>` : '')
  + [...new Set([...list, ...(selected && !list.includes(selected) ? [selected] : [])])]
    .map((x) => `<option value="${esc(x)}"${x === selected ? ' selected' : ''}>${esc(x)}</option>`).join('');

const rosterList = (roster: string[]) =>
  `<datalist id="subs-roster">${roster.map((p) => `<option value="${esc(p)}"></option>`).join('')}</datalist>`;

export function subForm(o: { sub?: Subscription; roster: string[]; orgs: string[]; today: string }): string {
  const s = o.sub;
  const type0 = SUB_TYPES[1];
  const types = SUB_TYPES.map((t) => `<option value="${esc(t.name)}" data-price="${t.price}" data-evenings="${t.evenings}" data-days="${t.days}"${
    t.name === (s?.type ?? type0.name) ? ' selected' : ''}>${esc(t.name)}</option>`).join('')
    + (s && !SUB_TYPES.some((t) => t.name === s.type) ? `<option value="${esc(s.type)}" selected>${esc(s.type)}</option>` : '');
  const method = s?.method ?? '';
  const radios = (['cash', 'card'] as const).map((m) =>
    `<label><input type="radio" name="method" value="${m}" required${m === method ? ' checked' : ''}> ${METHOD[m]}</label>`).join('');
  return `<form class="subs-form" id="sub-form"${s ? ` data-id="${esc(s.id)}"` : ''}>
    <h3 class="label">${s ? 'Редагувати абонемент' : 'Новий абонемент'}</h3>
    ${rosterList(o.roster)}
    <label>Гравець <input name="player" list="subs-roster" required maxlength="60" value="${esc(s?.player ?? '')}"></label>
    <label>Тип <select name="type">${types}</select></label>
    <label>Дата купівлі <input name="bought" type="date" required value="${esc(s?.bought ?? o.today)}"></label>
    <label>Ціна <input name="price" type="number" min="0" step="0.01" required value="${s ? s.price : type0.price}"></label>
    <label>Вечорів <input name="evenings" type="number" min="1" max="100" step="1" required value="${s ? s.evenings : type0.evenings}"></label>
    <label>Днів <input name="days" type="number" min="1" max="400" step="1" required value="${s ? s.days : type0.days}"></label>
    <fieldset class="fin-method"><legend>Як заплатив</legend>${radios}</fieldset>
    <label>Прийняв <select name="receiver">${options(o.orgs, s?.receiver ?? '', '–')}</select></label>
    <label>Заморозка з <input name="freeze" type="date" value="${esc(s?.freeze ?? '')}"></label>
    <label>Зіграно до сайту <input name="before" type="number" min="0" max="100" step="1" value="${s ? s.before : 0}"></label>
    <label class="grow">Коментар <input name="note" maxlength="200" value="${esc(s?.note ?? '')}"></label>
    <button type="submit" class="btn primary">Зберегти</button>
    <button type="button" class="btn" data-act="form-cancel">Скасувати</button>
    <p class="hint">Ціна, вечори й дні підставляються за типом; їх можна змінити. Заморозка — на ${7} днів, кінець зсувається.
      «Зіграно до сайту» — вечори, зіграні до дати початку обліку на сайті.</p>
  </form>`;
}

export function grantsTable(v: SubsView): string {
  const row = (g: GrantView) => `<tr>
      <td><b>${esc(g.player)}</b></td>
      <td>лишилось <b>${g.left}</b> з ${g.count}</td>
      <td>${dmy(g.given)} — до ${dmy(g.until)}</td>
      <td>${state(g.valid)}</td>
      <td class="cash-note">${esc(g.reason) || '<span class="muted">–</span>'}</td>
      <td><button type="button" class="btn sm" data-act="grant-edit" data-id="${esc(g.id)}">Ред.</button><button type="button" class="btn sm" data-act="grant-del" data-id="${esc(g.id)}">Вид.</button></td>
    </tr>`;
  const head = '<tr><th>Гравець</th><th>Вечори</th><th>Строк</th><th>Статус</th><th>За що</th><th></th></tr>';
  return split(v.grants, row, head, 'Безкоштовних вечорів ще не видавали.', 'Використані або прострочені');
}

export function grantForm(o: { grant?: FreeGrant; roster: string[]; today: string }): string {
  const g = o.grant;
  return `<form class="subs-form" id="grant-form"${g ? ` data-id="${esc(g.id)}"` : ''}>
    <h3 class="label">${g ? 'Редагувати видачу' : 'Видати безкоштовні вечори'}</h3>
    ${rosterList(o.roster)}
    <label>Гравець <input name="player" list="subs-roster" required maxlength="60" value="${esc(g?.player ?? '')}"></label>
    <label>Скільки <input name="count" type="number" min="1" max="500" step="1" required value="${g ? g.count : ''}"></label>
    <label class="grow">За що <input name="reason" maxlength="100" value="${esc(g?.reason ?? '')}"></label>
    <label>Видано <input name="given" type="date" required value="${esc(g?.given ?? o.today)}"></label>
    <label>Діє до <input name="until" type="date" required value="${esc(g?.until ?? '')}"></label>
    <button type="submit" class="btn primary">Зберегти</button>
    <button type="button" class="btn" data-act="form-cancel">Скасувати</button>
    <p class="hint">Вечір із банку — у вечорі кнопка «З банку» (у полі «Безкошт.» стане «з банку»). Старий залишок вписуй як нову видачу.</p>
  </form>`;
}
