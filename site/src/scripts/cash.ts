// /payments/cash/ («Рух коштів»): balance of cash and card from the saved evenings, old-debt repayments and the manual
// journal (income, expense, cash↔card transfer); bank amounts typed by hand. Finance users only.
import { onClubUser, signIn, signOutUser, type ClubAdmin } from '../lib/club/store';
import { buildLedger, isPayMethod, kyivToday } from '../lib/payments/payments';
import { explainError, setRecordMethod } from '../lib/payments/store';
import { buildCash, months, type CashAccount, type CashView, type EntryKind } from '../lib/cash/cash';
import { TRANSFER_CATEGORY } from '../lib/cash/categories';
import { balanceBox, cashSettings, entryForm, journal, noMethodList } from '../lib/cash/render';
import { addEntry, deleteEntry, loadCash, saveCashConfig, updateEntry, type CashData, type EntryInput } from '../lib/cash/store';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

let user: ClubAdmin | null | 'not-host' = null;
let data: CashData | null = null;
let view: CashView | null = null;
let month = kyivToday().slice(0, 7);
/** The open entry form: a new entry of a kind, or an existing entry by id. */
let form: { kind: EntryKind; id?: string } | null = null;
let busy = false;
const finance = (): ClubAdmin | null => (typeof user === 'object' && user?.finance ? user : null);

function say(text: string, error = false) {
  $('msg').textContent = text;
  $('msg').className = error ? 'msg msg-error' : 'msg';
}

async function refresh() {
  if (!finance()) { data = null; view = null; render(); return; }
  $('state').textContent = 'Завантаження…';
  try {
    data = await loadCash();
    const ledger = buildLedger(data.payments);
    view = buildCash({ fromDate: data.payments.cfg.fromDate, config: data.config, entries: data.entries, days: ledger.days, records: data.payments.records });
  } catch (e) {
    data = null; view = null;
    say(explainError(e), true);
  }
  render();
}

/** Disables every button while saving; afterwards re-enables only the ones it disabled. */
function lockButtons() {
  for (const b of document.querySelectorAll<HTMLButtonElement>('#content button')) {
    if (busy && !b.disabled) { b.disabled = true; b.dataset.locked = '1'; }
    else if (!busy && b.dataset.locked) { b.disabled = false; delete b.dataset.locked; }
  }
}

function renderEntry() {
  if (!data) return;
  const entry = form?.id ? data.entries.find((e) => e.id === form!.id) : undefined;
  $('entry').innerHTML = form ? entryForm({ kind: entry?.kind ?? form.kind, entry, today: kyivToday() }) : '';
}

function renderJournal() {
  if (!view) return;
  const list = months(view.rows, kyivToday());
  if (!list.includes(month)) month = list[0];
  $('journal').innerHTML = view.fromDate ? journal(view.rows, { month, months: list, editing: form?.id ?? null }) : '';
}

function render() {
  const u = typeof user === 'object' ? user : null;
  $('who').textContent = user === null ? 'Не увійшов' : user === 'not-host' ? 'Немає доступу (не ведучий)'
    : `${u!.name}${u!.finance ? '' : ' — немає позначки finance, доступу немає'}`;
  $('sign-in').hidden = user !== null;
  $('sign-out').hidden = user === null;
  $('content').hidden = !data;
  if (!data || !view) { $('state').textContent = ''; return; }
  $('state').textContent = view.fromDate ? `з ${view.fromDate.split('-').reverse().join('.')} · записів: ${data.entries.length}` : '';
  $('balance').innerHTML = balanceBox(view);
  $('no-method').innerHTML = noMethodList(view.noMethod);
  renderEntry();
  renderJournal();
  const cf = $<HTMLFormElement>('cash-config');
  if (!cf.dataset.filled) { cf.innerHTML = cashSettings(data.config, view.fromDate); cf.dataset.filled = '1'; }
  lockButtons();
}

async function run(work: (u: ClubAdmin) => Promise<unknown>, done: string) {
  const u = finance();
  if (!u || busy) return;
  busy = true;
  lockButtons();
  say('Зберігаю…');
  try {
    await work(u);
    say(done);
  } catch (e) {
    say(explainError(e), true);
  } finally {
    busy = false;
    await refresh();
  }
}

document.addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLElement>('#content [data-act]');
  if (!b || busy) return;
  const id = b.dataset.id ?? '';
  switch (b.dataset.act) {
    case 'new': form = { kind: b.dataset.kind as EntryKind }; break;
    case 'edit': {
      const e = data?.entries.find((x) => x.id === id);
      if (e) form = { kind: e.kind, id };
      break;
    }
    case 'entry-cancel': form = null; break;
    case 'del':
      if (confirm('Видалити запис?')) void run(async () => { await deleteEntry(id); if (form?.id === id) form = null; }, 'Запис видалено.');
      return;
    case 'set-method': {
      const method = b.dataset.method;
      if (isPayMethod(method)) void run((u) => setRecordMethod(id, method, u), 'Спосіб оплати збережено.');
      return;
    }
    default: return;
  }
  renderEntry();
  renderJournal();
  lockButtons();
  $('entry').querySelector<HTMLInputElement>('input[name="amount"]')?.focus();
});

document.addEventListener('change', (ev) => {
  const t = ev.target as HTMLElement;
  if (t.id === 'cash-month') { month = (t as HTMLSelectElement).value; renderJournal(); lockButtons(); }
});

const field = (f: HTMLFormElement, n: string) => (f.elements.namedItem(n) as HTMLInputElement | RadioNodeList | null)?.value.trim() ?? '';

/** Entry form → entry, or an error text. */
function readEntry(f: HTMLFormElement): EntryInput | string {
  const kind = f.dataset.kind as EntryKind;
  const date = field(f, 'date');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Вкажи дату.';
  const amount = Math.round(Number(field(f, 'amount')) * 100) / 100;
  if (!(amount > 0 && amount <= 1_000_000)) return 'Сума має бути більшою за 0 і не більшою за 1 000 000.';
  const method = field(f, 'method');
  if (!isPayMethod(method)) return kind === 'transfer' ? 'Вибери, звідки переміщуєш.' : 'Вибери: готівка чи карта.';
  const category = kind === 'transfer' ? TRANSFER_CATEGORY : field(f, 'category');
  if (!category || category.length > 60) return 'Вибери статтю.';
  const note = field(f, 'note');
  if (note.length > 200) return 'Коментар — до 200 символів.';
  return { date, kind, amount, method, category, note };
}

/** Settings form → cash config, or an error text. */
function readSettings(f: HTMLFormElement) {
  const num = (v: string) => (v === '' ? 0 : Number(v));
  const cash = num(field(f, 'openCash')), card = num(field(f, 'openCard'));
  if (!Number.isFinite(cash) || !Number.isFinite(card)) return 'Залишок на початок — числом.';
  const accounts: CashAccount[] = [];
  for (const tr of f.querySelectorAll<HTMLTableRowElement>('tr.cash-acc')) {
    const name = tr.querySelector<HTMLInputElement>('[name="accName"]')!.value.trim();
    const raw = tr.querySelector<HTMLInputElement>('[name="accAmount"]')!.value.trim();
    if (!name) continue;
    if (name.length > 60) return `Назва «${name.slice(0, 20)}…» — до 60 символів.`;
    const amount = num(raw);
    if (!Number.isFinite(amount)) return `${name}: сума — числом.`;
    accounts.push({ name, amount, inCard: tr.querySelector<HTMLInputElement>('[name="accIn"]')!.checked });
  }
  if (accounts.length > 30) return 'Не більше 30 рахунків.';
  return { opening: { cash, card }, accounts };
}

document.addEventListener('submit', (ev) => {
  const f = ev.target as HTMLFormElement;
  if (!f.closest('#content')) return;
  ev.preventDefault();
  if (busy) return;
  if (f.classList.contains('cash-entry')) {
    const e = readEntry(f);
    if (typeof e === 'string') return say(e, true);
    const id = f.dataset.id;
    month = e.date.slice(0, 7);
    void run(async (u) => { await (id ? updateEntry(id, e, u) : addEntry(e, u)); form = null; },
      id ? 'Запис змінено.' : 'Запис додано.');
  } else if (f.id === 'cash-config') {
    const c = readSettings(f);
    if (typeof c === 'string') return say(c, true);
    void run(async (u) => { await saveCashConfig(c, u); delete f.dataset.filled; }, 'Налаштування збережено.');
  }
});

$('sign-in').addEventListener('click', () => void signIn().catch((e) => say(String(e), true)));
$('sign-out').addEventListener('click', () => void signOutUser());
onClubUser((u) => { user = u; void refresh(); });
render();
