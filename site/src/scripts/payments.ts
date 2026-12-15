// /payments/ («Фінанси»): finance users mark who paid for each evening, see debts, pay off old debt, edit prices.
// After every load and save the page rewrites the players' playerDebts snapshots that changed («Мої борги» on /account/),
// but only once config.fromDate is set (cutover done).
import { onClubUser, signIn, signOutUser, type ClubAdmin } from '../lib/club/store';
import {
  buildLedger, carryFrozen, dayToDoc, FULL, isEventType, isPayMethod, kyivToday, markReceiver, parseOpening, snapshotsEnabled, snapshotWrites, stableJson,
  type DayDoc, type DayView, type EventType, type Mark, type PaymentsConfig,
} from '../lib/payments/payments';
import { configForm, dayBlock, debtTable, kpis } from '../lib/payments/render';
import { esc } from '../lib/appeals/render';
import {
  addRecord, deleteRecord, explainError, loadPayments, saveConfig, saveDay, setOpening, setRecordMethod, writeSnapshots, type PaymentsData,
} from '../lib/payments/store';
import { BANK_REASON, buildSubs, type SubsView } from '../lib/subs/subs';
import { loadSubs } from '../lib/subs/store';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

let user: ClubAdmin | null | 'not-host' = null;
let data: PaymentsData | null = null;
let ledger: ReturnType<typeof buildLedger> | null = null;
/** Subscriptions and the bank for the hints; undefined when they could not be loaded (the evenings still work). */
let subsView: SubsView | undefined;
let open: string | null = null;
let paying: string | null = null;
let debtFor: string | null = null;
const openDays = new Set<string>();
let firstLoad = true;
let busy = false;
let synced = '';
const finance = (): ClubAdmin | null => (typeof user === 'object' && user?.finance ? user : null);

function say(text: string, error = false) {
  $('msg').textContent = text;
  $('msg').className = error ? 'msg msg-error' : 'msg';
}

/** Rewrites the changed playerDebts snapshots; returns how many were written. */
async function syncSnapshots(u: ClubAdmin): Promise<number> {
  if (!data || !ledger) return 0;
  const writes = snapshotWrites(ledger.players, data.existing);
  const n = await writeSnapshots(writes, u);
  for (const [key, snap] of writes) data.existing.set(key, stableJson(snap));
  return n;
}

async function refresh() {
  const u = finance();
  if (!u) { data = null; ledger = null; render(); return; }
  $('state').textContent = 'Завантаження…';
  try {
    const [d, subs] = await Promise.all([loadPayments(), loadSubs().catch(() => null)]);
    data = d;
    ledger = buildLedger(data);
    subsView = subs ? buildSubs({ ...subs, days: ledger.days, today: kyivToday() }) : undefined;
    if (firstLoad && ledger.days[0]) openDays.add(ledger.days[0].date);
    firstLoad = false;
  } catch (e) {
    data = null; ledger = null;
    say(explainError(e), true);
  }
  render();
  if (!data) return;
  if (!snapshotsEnabled(data.cfg)) {
    synced = 'Задай дату початку в налаштуваннях — профілі гравців поки не оновлюються';
    renderState();
    return;
  }
  try {
    synced = `оновлено профілів: ${await syncSnapshots(u)}`;
  } catch (e) {
    synced = 'профілі не оновлено';
    say(`Профілі гравців не оновлено. ${explainError(e)}`, true);
  }
  renderState();
}

function renderState() {
  if (!ledger || !data) return;
  const from = data.cfg.fromDate ? ` · з ${data.cfg.fromDate.split('-').reverse().join('.')}` : '';
  $('state').textContent = `${ledger.days.length} вечорів${from}${synced ? ` · ${synced}` : ''}`;
}

const dayOpts = (date: string) => ({
  open: openDays.has(date), organizers: data?.cfg.organizers ?? [], statuses: [FULL, ...Object.keys(data?.cfg.prices.statuses ?? {})],
  subs: subsView,
});

function renderDay(date: string) {
  const view = ledger?.days.find((d) => d.date === date);
  const el = document.querySelector<HTMLFormElement>(`form.fin-day[data-date="${date}"]`);
  if (view && el) el.outerHTML = dayBlock(view, dayOpts(date));
  lockButtons();
}

function renderDebts() {
  if (!ledger) return;
  $('debts').innerHTML = debtTable(ledger.players, {
    onlyDebtors: $<HTMLInputElement>('only-debtors').checked, open, paying, today: kyivToday(), debtFor, roster: data?.roster ?? [],
  });
  lockButtons();
}

/** Disables every button while saving; afterwards re-enables only the ones it disabled (not those rendered disabled). */
function lockButtons() {
  for (const b of document.querySelectorAll<HTMLButtonElement>('#content button')) {
    if (busy && !b.disabled) { b.disabled = true; b.dataset.locked = '1'; }
    else if (!busy && b.dataset.locked) { b.disabled = false; delete b.dataset.locked; }
  }
}

function render() {
  const u = typeof user === 'object' ? user : null;
  $('who').textContent = user === null ? 'Не увійшов' : user === 'not-host' ? 'Немає доступу (не ведучий)'
    : `${u!.name}${u!.finance ? '' : ' — немає позначки finance, доступу немає'}`;
  $('sign-in').hidden = user !== null;
  $('sign-out').hidden = user === null;
  $('content').hidden = !data;
  if (!data || !ledger) { $('state').textContent = ''; return; }
  renderState();
  $('kpis').innerHTML = kpis(ledger, kyivToday().slice(0, 7));
  $('days').innerHTML = ledger.days.length ? ledger.days.map((d) => dayBlock(d, dayOpts(d.date))).join('')
    : '<p class="muted">Ще немає вечорів (ігри з сезону 32, з дати в налаштуваннях).</p>';
  renderDebts();
  const cf = $<HTMLFormElement>('config');
  if (!cf.dataset.filled) { cf.innerHTML = configForm(data.cfg, data.roster); cf.dataset.filled = '1'; }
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

/** A number field: empty = absent; otherwise a non-negative number. */
function numberOf(el: HTMLInputElement | null, label: string, errors: string[]): number | undefined {
  const v = el?.value.trim() ?? '';
  if (v === '') return undefined;
  const n = Number(v.replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) { errors.push(`${label}: «${v}» — не число`); return undefined; }
  return n;
}

/**
 * The evening's document from its form. What stays frozen per row is carryFrozen's call. The view is rebuilt with the
 * edits applied, so what gets frozen comes from the edited marks.
 */
function readDay(f: HTMLFormElement, view: DayView, recompute: boolean): DayDoc | string {
  const d = data!;
  const errors: string[] = [];
  const field = (n: string) => f.elements.namedItem(n) as HTMLInputElement | HTMLSelectElement | null;
  const t = field('eventType')?.value ?? '';
  const eventType: DayDoc['eventType'] = t === 'none' ? 'none' : isEventType(t) ? t : null;
  const eventPrice = numberOf(field('eventPrice') as HTMLInputElement | null, 'Ціна вечора', errors);
  const organizer = field('organizer')?.value ?? '';
  const stored = d.days.find((x) => x.date === view.date);
  const headChanged = eventType !== (stored?.eventType ?? null) || eventPrice !== stored?.eventPrice;
  const edits: Record<string, Mark> = {};
  for (const tr of f.querySelectorAll<HTMLTableRowElement>('tbody tr[data-p]')) {
    const player = tr.dataset.p!;
    const row = view.rows.find((r) => r.player === player);
    if (!row) continue;
    const q = <T extends Element>(n: string) => tr.querySelector<T>(`[name="${n}"]`);
    const m: Mark = {};
    const cash = numberOf(q('cash'), `${player}, готівка`, errors);
    const card = numberOf(q('card'), `${player}, карта`, errors);
    const amount = numberOf(q('amount'), `${player}, своя сума`, errors);
    if (cash !== undefined) m.cash = cash;
    if (card !== undefined) m.card = card;
    if (amount !== undefined) m.amount = amount;
    if (q<HTMLInputElement>('subscription')?.checked) m.subscription = true;
    if (q<HTMLInputElement>('russian')?.checked) m.russian = true;
    const free = q<HTMLInputElement>('free')?.value.trim() ?? '';
    if (free) m.free = free;
    const receiver = q<HTMLSelectElement>('receiver')?.value ?? '';
    const to = markReceiver(receiver, organizer, m);
    if (to) m.receiver = to;
    const status = q<HTMLSelectElement>('status')?.value ?? row.charge.status;
    if (status !== row.charge.status) m.status = status; // picked by hand
    edits[player] = carryFrozen(row.mark, m, { headChanged, recompute });
  }
  if (errors.length) return errors.join('; ');
  const head = { eventType, ...(eventPrice !== undefined ? { eventPrice } : {}), organizer };
  const draft: DayDoc = { date: view.date, ...head, marks: edits };
  const rebuilt = buildLedger({ ...d, days: [...d.days.filter((x) => x.date !== view.date), draft] }).days.find((x) => x.date === view.date);
  if (!rebuilt) return 'Вечір зник із розрахунку — онови сторінку.';
  return dayToDoc(rebuilt, edits, head);
}

function saveEvening(date: string, recompute: boolean) {
  const f = document.querySelector<HTMLFormElement>(`form.fin-day[data-date="${date}"]`);
  const view = ledger?.days.find((d) => d.date === date);
  if (!f || !view || !data) return;
  const doc = readDay(f, view, recompute);
  if (typeof doc === 'string') return say(doc, true);
  void run((u) => saveDay(doc, u), recompute ? 'Вечір перераховано і збережено.' : 'Вечір збережено.');
}

document.addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLElement>('#content [data-act]');
  if (!b || busy) return;
  const p = b.dataset.p ?? null;
  switch (b.dataset.act) {
    case 'toggle-day': {
      const date = b.dataset.date!;
      if (openDays.has(date)) openDays.delete(date); else openDays.add(date);
      renderDay(date);
      return;
    }
    case 'judge-free':
    case 'bank-free': {
      const tr = [...document.querySelectorAll<HTMLTableRowElement>(`form.fin-day[data-date="${b.dataset.date}"] tbody tr[data-p]`)]
        .find((x) => x.dataset.p === p);
      const input = tr?.querySelector<HTMLInputElement>('[name="free"]');
      const reason = b.dataset.act === 'bank-free' ? BANK_REASON : 'суддя';
      if (input) { input.value = reason; (b as HTMLButtonElement).disabled = true; say(`${p}: безкоштовно (${reason}) — натисни «Зберегти».`); }
      return;
    }
    case 'recompute':
      if (confirm('Перерахувати вечір за поточними цінами і статусами та зберегти?')) saveEvening(b.dataset.date!, true);
      return;
    case 'open': open = open === p ? null : p; paying = null; break;
    case 'pay': open = p; paying = p; break;
    case 'debt': debtFor = debtFor === p ? null : p; break;
    case 'debt-cancel': debtFor = null; break;
    case 'set-method': {
      const method = b.dataset.method;
      if (isPayMethod(method)) void run((u) => setRecordMethod(b.dataset.id!, method, u), 'Спосіб оплати збережено.');
      return;
    }
    case 'pay-cancel': paying = null; break;
    case 'del-record':
      if (confirm('Видалити цю оплату?')) void run(() => deleteRecord(b.dataset.id!), 'Оплату видалено.');
      return;
    default: return;
  }
  renderDebts();
});

function configErrors(list: string[]) {
  $('cfg-msg').innerHTML = list.length ? `<p>Не збережено, виправ:</p><ul>${list.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
}

/** Settings form → config; error lines instead when a name is not in the roster or a line cannot be read. */
function readConfig(f: HTMLFormElement): PaymentsConfig | string[] {
  const d = data!;
  const errors: string[] = [];
  const v = (n: string) => (f.elements.namedItem(n) as HTMLInputElement | HTMLTextAreaElement | null)?.value.trim() ?? '';
  const num = (n: string, label: string) => numberOf(f.elements.namedItem(n) as HTMLInputElement | null, label, errors);
  const required = (n: string, label: string) => {
    const x = num(n, label);
    if (x === undefined && v(n) === '') errors.push(`${label}: порожньо`);
    return x ?? 0;
  };
  const lines = (n: string) => [...new Set(v(n).split('\n').map((s) => s.trim()).filter(Boolean))];
  const roster = new Set(d.roster);
  const known = (raw: string, where: string) => {
    const name = d.resolve(raw);
    if (!roster.has(name)) errors.push(`${where}: «${raw}» немає в ростері`);
    return name;
  };

  const weekday: Record<string, number> = {};
  for (let i = 1; i <= 7; i++) weekday[String(i)] = required(`wd${i}`, `Ціна «${FULL}», день ${i}`);
  const events: PaymentsConfig['prices']['events'] = {};
  for (const k of ['marathon', 'series', 'minicap', 'bigcap', 'tournament'] as EventType[]) {
    const x = num(`ev-${k}`, `Ціна «${k}»`);
    if (x !== undefined) events[k] = x;
  }
  const statusPrices: Record<string, number> = {};
  for (const line of lines('statusPrices')) {
    const m = line.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)$/);
    if (!m) { errors.push(`Статуси і ціни: «${line}» — потрібно «Статус⇥ціна»`); continue; }
    if (m[1].trim() !== FULL) statusPrices[m[1].trim()] = Number(m[2].replace(',', '.'));
  }
  const statuses: Record<string, string> = {};
  for (const line of lines('statuses')) {
    const m = line.includes('\t') ? line.match(/^(.+?)\t+(.+)$/) : line.match(/^(.+)\s+(\S+)$/);
    if (!m) { errors.push(`Статуси гравців: «${line}» — потрібно «Гравець⇥статус»`); continue; }
    const status = m[2].trim();
    if (status !== FULL && !(status in statusPrices)) { errors.push(`Статуси гравців: статусу «${status}» немає в списку цін`); continue; }
    const name = known(m[1].trim(), 'Статуси гравців');
    if (status !== FULL) statuses[name] = status;
  }
  const organizers = [...new Set(lines('organizers').map((n) => known(n, 'Організатори')))];
  const opening = parseOpening(v('opening'), d.resolve, roster);
  for (const n of opening.unknown) errors.push(`Сальдо: «${n}» немає в ростері`);
  for (const l of opening.invalid) errors.push(`Сальдо: не розібрав рядок «${l}»`);
  const telegram: Record<string, string> = {};
  for (const line of lines('telegram')) {
    const m = line.match(/^(.*\S)\s+(@?[A-Za-z0-9_]{3,})$/);
    if (!m) { errors.push(`Telegram: «${line}» — потрібно «Ім'я @нік»`); continue; }
    telegram[known(m[1], 'Telegram')] = m[2].startsWith('@') ? m[2] : `@${m[2]}`;
  }
  const fromDate = v('fromDate');
  if (errors.length) return errors;
  return {
    prices: { weekday, statuses: statusPrices, single: required('single', '1 гра'), events },
    orgPerPlayer: required('orgPerPlayer', 'Оргу за гравця'),
    statuses, organizers, opening: opening.balances, fromDate, telegram,
  };
}

document.addEventListener('submit', (ev) => {
  const f = ev.target as HTMLFormElement;
  if (!f.closest('#content')) return;
  ev.preventDefault();
  if (busy) return;
  if (f.classList.contains('fin-day')) saveEvening(f.dataset.date!, false);
  else if (f.classList.contains('fin-pay')) {
    const v = (n: string) => (f.elements.namedItem(n) as HTMLInputElement | null)?.value.trim() ?? '';
    const amount = Number(v('amount'));
    if (!(amount > 0)) return say('Сума має бути більшою за 0.', true);
    const method = v('method');
    if (!isPayMethod(method)) return say('Вибери: готівка чи карта.', true);
    const player = f.dataset.p!;
    void run(async (u) => { await addRecord({ player, amount, date: v('date'), note: v('note'), method }, u); paying = null; },
      `Оплату ${amount} ₴ від ${player} збережено.`);
  } else if (f.classList.contains('fin-debt') || f.classList.contains('fin-debt-new')) {
    const v = (n: string) => (f.elements.namedItem(n) as HTMLInputElement | null)?.value.trim() ?? '';
    const amount = Number(v('amount'));
    if (v('amount') === '' || !Number.isFinite(amount)) return say('Вкажи суму боргу числом.', true);
    const raw = f.dataset.p ?? v('player');
    const player = data ? data.resolve(raw) : raw;
    if (!data?.roster.includes(player)) return say(`«${raw}» немає в ростері.`, true);
    void run(async (u) => { await setOpening(player, amount, u); delete $('config').dataset.filled; debtFor = null; },
      amount ? `Борг ${player} на початок: ${amount} ₴.` : `Борг ${player} на початок прибрано.`);
  } else if (f.id === 'config') {
    const cfg = readConfig(f);
    configErrors(Array.isArray(cfg) ? cfg : []);
    if (Array.isArray(cfg)) return say('Налаштування не збережено — див. список під формою.', true);
    void run(async (u) => { await saveConfig(cfg, u); delete f.dataset.filled; }, 'Налаштування збережено.');
  }
});

$('only-debtors').addEventListener('change', renderDebts);
$('sign-in').addEventListener('click', () => void signIn().catch((e) => say(String(e), true)));
$('sign-out').addEventListener('click', () => void signOutUser());
onClubUser((u) => { user = u; firstLoad = true; void refresh(); });
render();
