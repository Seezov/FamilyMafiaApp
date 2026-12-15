// /payments/pnl/ (P&L): income and expense per category per month, read-only. Finance users only.
import { onClubUser, signIn, signOutUser, type ClubAdmin } from '../lib/club/store';
import { buildLedger, kyivToday } from '../lib/payments/payments';
import { explainError } from '../lib/payments/store';
import { loadCash } from '../lib/cash/store';
import { buildPnl } from '../lib/cash/pnl';
import { pnlNote, pnlTable } from '../lib/cash/pnl-render';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
let user: ClubAdmin | null | 'not-host' = null;

function say(text: string, error = false) {
  $('msg').textContent = text;
  $('msg').className = error ? 'msg msg-error' : 'msg';
}

function renderAccess(loaded: boolean) {
  const u = typeof user === 'object' ? user : null;
  $('who').textContent = user === null ? 'Не увійшов' : user === 'not-host' ? 'Немає доступу (не ведучий)'
    : `${u!.name}${u!.finance ? '' : ' — немає позначки finance, доступу немає'}`;
  $('sign-in').hidden = user !== null;
  $('sign-out').hidden = user === null;
  $('content').hidden = !loaded;
  if (!loaded) $('state').textContent = '';
}

async function refresh() {
  const u = typeof user === 'object' && user?.finance ? user : null;
  if (!u) { renderAccess(false); return; }
  $('state').textContent = 'Завантаження…';
  try {
    const data = await loadCash();
    const fromDate = data.payments.cfg.fromDate;
    const v = buildPnl({ fromDate, today: kyivToday(), entries: data.entries, days: buildLedger(data.payments).days, records: data.payments.records, subs: data.subs });
    $('note').innerHTML = pnlNote(v, fromDate);
    $('pnl').innerHTML = v.months.length ? pnlTable(v) : '';
    $('pnl').hidden = !v.months.length;
    $('state').textContent = fromDate ? `з ${fromDate.split('-').reverse().join('.')}` : '';
    renderAccess(true);
  } catch (e) {
    say(explainError(e), true);
    renderAccess(false);
  }
}

$('sign-in').addEventListener('click', () => void signIn().catch((e) => say(String(e), true)));
$('sign-out').addEventListener('click', () => void signOutUser());
onClubUser((u) => { user = u; void refresh(); });
renderAccess(false);
