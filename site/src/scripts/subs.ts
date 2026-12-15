// /payments/subs/ («Абонементи»): subscriptions and banked free evenings; played evenings come from the saved evenings.
// Finance users only.
import { onClubUser, signIn, signOutUser, type ClubAdmin } from '../lib/club/store';
import { buildLedger, kyivToday } from '../lib/payments/payments';
import { explainError, loadPayments, type PaymentsData } from '../lib/payments/store';
import { buildSubs, readGrant, readSub, type SubsView } from '../lib/subs/subs';
import { grantForm, grantsTable, subForm, subsTable } from '../lib/subs/render';
import { deleteGrant, deleteSub, loadSubs, saveGrant, saveSub, type SubsData } from '../lib/subs/store';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

let user: ClubAdmin | null | 'not-host' = null;
let payments: PaymentsData | null = null;
let subs: SubsData | null = null;
let view: SubsView | null = null;
let busy = false;
const finance = (): ClubAdmin | null => (typeof user === 'object' && user?.finance ? user : null);

function say(text: string, error = false) {
  $('msg').textContent = text;
  $('msg').className = error ? 'msg msg-error' : 'msg';
}

async function refresh() {
  if (!finance()) { payments = null; subs = null; view = null; closeForms(); render(); return; }
  $('state').textContent = 'Завантаження…';
  try {
    [payments, subs] = await Promise.all([loadPayments(), loadSubs()]);
    view = buildSubs({ subs: subs.subs, grants: subs.grants, days: buildLedger(payments).days, today: kyivToday() });
  } catch (e) {
    payments = null; subs = null; view = null;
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

function render() {
  const u = typeof user === 'object' ? user : null;
  $('who').textContent = user === null ? 'Не увійшов' : user === 'not-host' ? 'Немає доступу (не ведучий)'
    : `${u!.name}${u!.finance ? '' : ' — немає позначки finance, доступу немає'}`;
  $('sign-in').hidden = user !== null;
  $('sign-out').hidden = user === null;
  $('content').hidden = !view;
  if (!view) { $('state').textContent = ''; return; }
  const live = view.subs.filter((s) => s.valid).length;
  $('state').textContent = `дійсних абонементів: ${live}`;
  $('subs').innerHTML = subsTable(view);
  $('grants').innerHTML = grantsTable(view);
  lockButtons();
}

/** The edit panels are drawn only on a click, so a failed save keeps what was typed. */
function closeForms() { $('sub-edit').innerHTML = ''; $('grant-edit').innerHTML = ''; }

async function run(work: (u: ClubAdmin) => Promise<unknown>, done: string, after?: () => void) {
  const u = finance();
  if (!u || busy) return;
  busy = true;
  lockButtons();
  say('Зберігаю…');
  try {
    await work(u);
    after?.();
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
  if (!b || busy || !payments || !subs) return;
  const id = b.dataset.id ?? '';
  const today = kyivToday();
  switch (b.dataset.act) {
    case 'sub-new':
    case 'sub-edit': {
      const sub = subs.subs.find((s) => s.id === id);
      $('sub-edit').innerHTML = subForm({ sub, roster: payments.roster, orgs: payments.cfg.organizers, today });
      $('sub-edit').querySelector<HTMLInputElement>('input[name="player"]')?.focus();
      break;
    }
    case 'grant-new':
    case 'grant-edit': {
      const grant = subs.grants.find((g) => g.id === id);
      $('grant-edit').innerHTML = grantForm({ grant, roster: payments.roster, today });
      $('grant-edit').querySelector<HTMLInputElement>('input[name="player"]')?.focus();
      break;
    }
    case 'form-cancel': b.closest('form')!.remove(); break;
    case 'sub-del':
      if (confirm('Видалити абонемент?')) void run(() => deleteSub(id), 'Абонемент видалено.', () => { if ($('sub-form')?.dataset.id === id) closeForms(); });
      return;
    case 'grant-del':
      if (confirm('Видалити видачу?')) void run(() => deleteGrant(id), 'Видачу видалено.', () => { if ($('grant-form')?.dataset.id === id) closeForms(); });
      return;
    default: return;
  }
  lockButtons();
});

// A new type fills its price, evenings and days.
document.addEventListener('change', (ev) => {
  const t = ev.target as HTMLSelectElement;
  if (t.name !== 'type' || !t.closest('#sub-form')) return;
  const o = t.selectedOptions[0], f = t.form!;
  for (const k of ['price', 'evenings', 'days'] as const) {
    const v = o?.dataset[k];
    if (v !== undefined) (f.elements.namedItem(k) as HTMLInputElement).value = v;
  }
});

const values = (f: HTMLFormElement): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [k, v] of new FormData(f)) out[k] = String(v);
  return out;
};

/** A typed name → its roster name, or an error text. */
function rosterName(raw: string): string | { error: string } {
  const name = payments!.resolve(raw.trim());
  return payments!.roster.includes(name) ? name : { error: `«${raw.trim()}» немає в ростері.` };
}

document.addEventListener('submit', (ev) => {
  const f = ev.target as HTMLFormElement;
  if (!f.closest('#content')) return;
  ev.preventDefault();
  if (busy || !payments) return;
  const id = f.dataset.id ?? null;
  if (f.id === 'sub-form') {
    const s = readSub(values(f));
    if (typeof s === 'string') return say(s, true);
    const player = rosterName(s.player);
    if (typeof player !== 'string') return say(player.error, true);
    void run((u) => saveSub(id, { ...s, player }, u), id ? 'Абонемент змінено.' : 'Абонемент додано.', closeForms);
  } else if (f.id === 'grant-form') {
    const g = readGrant(values(f));
    if (typeof g === 'string') return say(g, true);
    const player = rosterName(g.player);
    if (typeof player !== 'string') return say(player.error, true);
    void run((u) => saveGrant(id, { ...g, player }, u), id ? 'Видачу змінено.' : 'Вечори видано.', closeForms);
  }
});

$('sign-in').addEventListener('click', () => void signIn().catch((e) => say(String(e), true)));
$('sign-out').addEventListener('click', () => void signOutUser());
onClubUser((u) => { user = u; void refresh(); });
render();
