// The /host/ page: sign-in, a host's games, and the protocol form.
import { canonicalName, docToForm, draftKey, emptyForm, eveningDate, formToDoc, nextGameNumber, nextRole, parseNumber, pickDraft, syncSeatComment, wrapDraft } from '../lib/hosting/form';
import { supportFivePoints } from '../lib/hosting/points';
import { deleteSeries, updateSeries, explainError, explainSaveError, listSeasonGames, listSeries, millis, onUser, saveGame, saveSeries, signIn, signOutUser, type HostUser, type Series } from '../lib/hosting/store';
import { MAX_SERIES_GAMES, SEATS, SERIES_LABEL, extraRound, seating, seatingTable, seriesGameLabel, substitute, type SeriesType } from '../lib/hosting/seating';
import { type FormState, type GameDoc, type Role } from '../lib/hosting/types';
import { GUEST, isGuest, validate } from '../lib/hosting/validate';
import { findByCardId } from '../lib/hosting/edit-link';
import { loadRoster } from '../lib/roster/store';
import { aliasPairs, autocompleteNames } from '../lib/roster/roster';
import { loadClubSeasons } from '../lib/seasons/store';
import { followDefault, hostDefaultSeason } from '../lib/seasons/seasons';
import { ADDITIONAL_VALUES, PENALTY_VALUES, PROTOCOL_VALUES } from '../lib/hosting/additional';

const page = JSON.parse(document.getElementById('host-data')!.textContent!) as { names: string[]; defaultSeason: number | null; aliases: [string, string][] };
const aliases = new Map(page.aliases);
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const store = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string | null) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } },
};
const today = () => eveningDate(); // the club evening: after midnight still counts as the day before
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const ROLE_LETTER: Record<Role, string> = { 'Мирний': 'М', 'Мафія': 'Ч', 'Дон': 'Д', 'Шериф': 'Ш' };
const isNew = (name: string) => !!name.trim() && !isGuest(name) && !page.names.includes(name.trim());

// The baked list is as of the last build; a player an admin just added shows up here at once.
void loadRoster().then((r) => {
  if (!r) return;
  page.names = autocompleteNames(r);
  aliases.clear();
  for (const [k, v] of aliasPairs(r)) aliases.set(k, v);
  document.getElementById('names')!.innerHTML = page.names.map((n) => `<option value="${esc(n)}">`).join('');
}).catch(() => { /* keep the baked list */ });

let user: HostUser | null = null;
let games: (GameDoc & { id: string })[] = [];
let form: FormState = emptyForm(page.defaultSeason, today());
// The live default: the newest club season whose start date has come (config/seasons),
// else the build's. A form still on the old default follows it.
let formOpened = false; // a form the host opened, or a season they picked, keeps its season
const seasonReady = loadClubSeasons().then((list) => {
  seasonIds = list.map((s) => s.id);
  const d = hostDefaultSeason(list, today(), page.defaultSeason);
  if (d === page.defaultSeason) return;
  const old = page.defaultSeason;
  page.defaultSeason = d;
  form.season = followDefault(form.season, old, d, formOpened);
}).catch(() => { /* keep the build's default */ });
let editing: { id: string; updatedAtMillis: number; createdBy?: string; host?: string } | null = null;

function show(view: 'signed-out' | 'not-host' | 'list-view' | 'game-form' | 'series-view') {
  for (const id of ['signed-out', 'not-host', 'list-view', 'game-form', 'series-view']) $(id).hidden = id !== view;
}

// ── Draft (per game id) ───────────────────────────────────────────────────
const saveDraft = () => store.set(draftKey(editing?.id ?? null), wrapDraft(form, editing?.updatedAtMillis ?? null));
const loadDraft = (id: string | null, serverMillis: number | null) => pickDraft(store.get(draftKey(id)), serverMillis, today());

// ── List ──────────────────────────────────────────────────────────────────
async function refreshList() {
  const season = form.season ?? page.defaultSeason;
  games = season ? await listSeasonGames(season) : [];
  const visible = games
    .filter((g) => user!.admin || g.createdBy === user!.uid || g.host === user!.name || g.date === today())
    .sort((a, b) => b.date.localeCompare(a.date) || a.table - b.table || b.gameNumber - a.gameNumber);
  const label = { city: 'Місто', mafia: 'Мафія', unrated: 'Не рейтинг' } as const;
  $('games').innerHTML = visible.length
    ? visible.map((g) => `<button class="box game-row" data-id="${esc(g.id)}" type="button">
        <b>${esc(g.date)}</b> · стіл ${esc(g.table)} · гра ${esc(g.gameNumber)} · ${esc(g.host)} · ${esc(label[g.result] ?? g.result)}</button>`).join('')
    : '<p class="label">Ігор ще немає.</p>';
}

// ── Form rendering ────────────────────────────────────────────────────────
/** A dropdown cell: blank, then the allowed values; a stored value outside the list stays selectable. */
const sel = (k: string, label: string, v: string, values: readonly number[], minus = false) => {
  const cur = v.trim() ? String(Number(v.replace(',', '.'))) : '';
  const opts = values.map(String);
  if (cur && cur !== '0' && !opts.includes(cur)) opts.push(cur);
  const shown = (o: string) => (minus ? `−${o}` : o);
  return `<td><select data-k="${k}" aria-label="${label}"><option value=""></option>${opts
    .map((o) => `<option value="${o}"${o === cur ? ' selected' : ''}>${shown(o)}</option>`).join('')}</select></td>`;
};

/** <option>s for 1..max (plus the current value if it is outside), with an optional blank first. */
const range = (max: number) => Array.from({ length: max }, (_, i) => i + 1);
const options = (values: number[], raw: number | null | undefined, blank?: string) => {
  const cur = Number.isInteger(raw) ? raw : null; // stored docs are untrusted: never put a non-number into the HTML
  const vs = cur && !values.includes(cur) ? [...values, cur] : values;
  return (blank !== undefined ? `<option value="">${blank}</option>` : '')
    + vs.map((v) => `<option value="${v}"${v === cur ? ' selected' : ''}>${v}</option>`).join('');
};
/** A seat-number dropdown (1–10). */
const slotSel = (k: string, cur: number | null | undefined, label: string, blank = '') =>
  `<select data-k="${k}" aria-label="${label}">${options(range(10), cur || null, blank)}</select>`;
let seasonIds: number[] = [];
function fillSeason(id: string, cur: number | null) {
  $(id).innerHTML = options([...seasonIds].sort((a, b) => b - a), cur, cur === null ? '' : undefined);
}
function fillGameNumber(n: number | null) { $('f-number').innerHTML = options(range(20), n, n === null ? '' : undefined); }

// Fouls are not tracked for now: no column (a stored value is kept as is).
function renderSeats() {
  $('seats').querySelector('tbody')!.innerHTML = form.seats.map((s, i) => `
    <tr class="seat" data-i="${i}">
      <td>${i + 1}</td>
      <td class="pl"><input data-k="player" class="${isNew(s.player) ? 'new' : ''}" list="names" autocomplete="off"
        value="${esc(s.player)}" aria-label="Гравець ${i + 1}" title="${isNew(s.player) ? 'новий гравець' : ''}" /></td>
      <td><button type="button" class="role" data-role="${esc(s.role)}" title="${esc(s.role)}" aria-label="Роль: ${esc(s.role)}">${esc(ROLE_LETTER[s.role] ?? '?')}</button></td>
      ${sel('additional', 'Доп', s.additional, ADDITIONAL_VALUES)}${sel('penalty', 'Штраф', s.penalty, PENALTY_VALUES, true)}
      ${sel('protocolAdditional', 'ПрДод', s.protocolAdditional, PROTOCOL_VALUES)}${sel('protocolPenalty', 'ПрШтраф', s.protocolPenalty, PROTOCOL_VALUES, true)}
    </tr>`).join('');
}

const dot = (black: boolean) =>
  `<button type="button" class="dot ${black ? 'black' : 'red'}" data-k="color" aria-label="${black ? 'чорний' : 'червоний'}" title="${black ? 'чорний' : 'червоний'}"></button>`;

function renderSupport() {
  $('support').innerHTML = Array.from({ length: 5 }, (_, j) => {
    const g = form.supportFive[j] ?? 0;
    return `<span class="cell" data-j="${j}">${slotSel('slot', g ? Math.abs(g) : null, `Опорна ${j + 1}`)}${dot(g < 0)}</span>`;
  }).join('');
  renderOp();
}

function renderOp() {
  $('op-value').textContent = form.firstKilled
    ? `ОП гравця ${form.firstKilled}: ${supportFivePoints(form.supportFive, form.seats.map((s) => s.role)).toFixed(2)}`
    : '';
}

function renderProtocol() {
  $('protocol').innerHTML = form.protocol.map((p, j) => `
    <div class="row" data-j="${j}">
      <label>вбитий ${slotSel('slot', p.slot, 'вбитий')}</label>
      <label>версія ${slotSel('version', p.version, 'версія')}</label>
      <label>колір ${slotSel('cslot', p.color?.slot, 'колір')}</label>
      ${dot(!!p.color?.black)}
      <button class="x" type="button" data-remove aria-label="Прибрати">✕</button>
    </div>`).join('');
}

function renderComments() {
  $('comments').innerHTML = form.comments.map((c, j) => `
    <div class="row" data-j="${j}">
      ${slotSel('slot', c.slot, 'Номер гравця', '№')}
      <input data-k="text" value="${esc(c.text)}" aria-label="Коментар" />
      <button class="x" type="button" data-remove aria-label="Прибрати">✕</button>
    </div>`).join('');
}

function renderAll() {
  fillSeason('f-season', form.season);
  $<HTMLInputElement>('f-date').value = form.date;
  $<HTMLSelectElement>('f-table').value = String(form.table);
  fillGameNumber(form.gameNumber);
  $<HTMLInputElement>('f-host').value = form.host;
  $<HTMLInputElement>('f-label').value = form.label ?? '';
  fillSeriesPicker();
  $<HTMLInputElement>('f-first').value = form.firstKilled ? String(form.firstKilled) : '';
  document.querySelectorAll<HTMLInputElement>('input[name=result]').forEach((r) => { r.checked = r.value === form.result; });
  renderSeats(); renderSupport(); renderProtocol(); renderComments();
  showMessages(false);
}

let saving = false;
function showMessages(highlight: boolean) {
  const r = validate(form, aliases);
  document.querySelectorAll('.invalid').forEach((el) => el.classList.remove('invalid'));
  if (highlight) {
    const map: Record<string, string> = { host: 'f-host', result: 'f-result', season: 'f-season', gameNumber: 'f-number', date: 'f-date', protocol: 'protocol', supportFive: 'support', firstKilled: 'f-first', roles: 'seats', comments: 'comments' };
    for (const f of r.fields) {
      const m = /^seat-(\d+)-(player|additional|penalty)$/.exec(f);
      const el = m ? document.querySelector(`.seat[data-i="${+m[1] - 1}"] [data-k=${m[2]}]`) : document.getElementById(map[f]);
      el?.classList.add('invalid');
    }
  }
  // «Зберегти» stays disabled until the game is complete; the hint says what is still missing.
  if (!saving) $<HTMLButtonElement>('save').disabled = r.errors.length > 0;
  $('missing').textContent = r.errors.length ? `Щоб зберегти: ${r.errors.join(' · ')}` : '';
  $('messages').innerHTML = [
    ...(highlight ? r.errors.map((e) => `<p class="msg-error">${esc(e)}</p>`) : []),
    ...r.warnings.map((w) => `<p class="msg-warn">⚠ ${esc(w)}</p>`),
  ].join('');
  return r;
}

const changed = () => { saveDraft(); renderOp(); showMessages(false); };

// ── Reading compound inputs back ──────────────────────────────────────────
const isBlackDot = (el: Element | null) => !!el?.classList.contains('black');

function readSupport() {
  form.supportFive = [...$('support').querySelectorAll<HTMLElement>('.cell')]
    .map((c) => {
      const n = Number(c.querySelector<HTMLInputElement>('[data-k=slot]')!.value) || 0;
      return isBlackDot(c.querySelector('.dot')) ? -n : n;
    })
    .filter((x) => x !== 0);
}

function readProtocolRow(row: HTMLElement) {
  const p = form.protocol[+row.dataset.j!];
  const v = (key: string) => Number(row.querySelector<HTMLInputElement>(`[data-k=${key}]`)!.value) || 0;
  p.slot = v('slot');
  p.version = v('version') || null;
  p.color = v('cslot') ? { slot: v('cslot'), black: isBlackDot(row.querySelector('.dot')) } : null;
}

function readCommentRow(row: HTMLElement) {
  const c = form.comments[+row.dataset.j!];
  c.slot = Number(row.querySelector<HTMLInputElement>('[data-k=slot]')!.value) || 0;
  c.text = row.querySelector<HTMLInputElement>('[data-k=text]')!.value;
}

function onEdit(t: HTMLInputElement | HTMLSelectElement) {
  const seat = t.closest<HTMLElement>('.seat');
  const row = t.closest<HTMLElement>('.row');
  const k = t.dataset.k;
  if (t.id === 'f-season') form.season = t.value ? Number(t.value) : null;
  else if (t.id === 'f-date') {
    form.date = t.value;
    if (!editing) { form.gameNumber = nextGameNumber(games, form.date, form.table); fillGameNumber(form.gameNumber); }
    fillSeriesPicker();
  }
  else if (t.id === 'f-label') form.label = t.value;
  else if (t.id === 'f-series') { applySeriesGame(t.value); return; }
  else if (t.id === 'f-number') form.gameNumber = t.value ? Number(t.value) : null;
  else if (t.id === 'f-host') form.host = t.value;
  else if (t.id === 'f-table') {
    form.table = Number(t.value) as 1 | 2;
    if (!editing) { form.gameNumber = nextGameNumber(games, form.date, form.table); fillGameNumber(form.gameNumber); }
  } else if (t.id === 'f-first') {
    form.firstKilled = Number(t.value) || 0;
    if (form.firstKilled && !form.protocol.length) { form.protocol = [{ slot: form.firstKilled, version: null, color: null }]; renderProtocol(); }
  } else if (t.getAttribute('name') === 'result') form.result = t.value as FormState['result'];
  else if (seat && k) {
    const s = form.seats[+seat.dataset.i!];
    if (k === 'fouls') s.fouls = Math.max(0, Math.min(4, Number(t.value) || 0));
    else (s as unknown as Record<string, string>)[k] = t.value;
    if (k === 'player') { t.classList.toggle('new', isNew(t.value)); t.title = isNew(t.value) ? 'новий гравець' : ''; }
    if (k === 'additional' || k === 'penalty') {
      form.comments = syncSeatComment(form.comments, +seat.dataset.i! + 1, !!(parseNumber(s.additional) || parseNumber(s.penalty)));
      renderComments();
    }
  } else if (t.closest('#support')) readSupport();
  else if (row?.parentElement?.id === 'protocol') readProtocolRow(row);
  else if (row?.parentElement?.id === 'comments') readCommentRow(row);
  changed();
}

$('game-form').addEventListener('input', (e) => {
  const t = e.target as HTMLInputElement;
  if (t.tagName !== 'SELECT') onEdit(t);
});
$('game-form').addEventListener('change', (e) => {
  const t = e.target as HTMLInputElement | HTMLSelectElement;
  if (t.tagName === 'SELECT' || t.getAttribute('name') === 'result') onEdit(t);
});

$('game-form').addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t.classList.contains('role')) {
    const s = form.seats[+t.closest<HTMLElement>('.seat')!.dataset.i!];
    s.role = nextRole(form.seats.map((x) => x.role), +t.closest<HTMLElement>('.seat')!.dataset.i!);
    t.dataset.role = s.role; t.textContent = ROLE_LETTER[s.role]; t.title = s.role;
    t.setAttribute('aria-label', `Роль: ${s.role}`);
    changed();
  } else if (t.classList.contains('dot')) {
    const black = !t.classList.contains('black');
    t.classList.toggle('black', black); t.classList.toggle('red', !black);
    t.title = black ? 'чорний' : 'червоний'; t.setAttribute('aria-label', t.title);
    const row = t.closest<HTMLElement>('.row');
    if (t.closest('#support')) readSupport(); else if (row) readProtocolRow(row);
    changed();
  } else if (t.hasAttribute('data-remove')) {
    const row = t.closest<HTMLElement>('.row')!;
    const isProtocol = row.parentElement!.id === 'protocol';
    (isProtocol ? form.protocol : form.comments).splice(+row.dataset.j!, 1);
    if (isProtocol) renderProtocol(); else renderComments();
    changed();
  }
});

$('add-protocol').addEventListener('click', () => { form.protocol.push({ slot: 0, version: null, color: null }); renderProtocol(); changed(); });
$('add-comment').addEventListener('click', () => { form.comments.push({ slot: 0, text: '' }); renderComments(); changed(); });

$('game-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const r = showMessages(true);
  if (r.errors.length || !user) return;
  const btn = $<HTMLButtonElement>('save');
  if (btn.disabled || saving) return;
  if (r.emptySeats.length) {
    if (!(await confirmGuests(r.emptySeats))) return;
    for (const n of r.emptySeats) form.seats[n - 1].player = GUEST;
  }
  // Nicknames / other spellings → the roster's display name (the profile's name; appeals match by it).
  for (const s of form.seats) if (!isGuest(s.player)) s.player = canonicalName(s.player, aliases);
  form.host = canonicalName(form.host, aliases);
  renderSeats(); $<HTMLInputElement>('f-host').value = form.host; saveDraft();
  btn.disabled = true;
  saving = true;
  try {
    await saveGame(formToDoc(form), editing, user);
    store.set(draftKey(editing?.id ?? null), null);
    $('messages').innerHTML = '<p>Гру збережено. У статистиці зʼявиться протягом години.</p>';
    // The button stays disabled until the list is back: a second tap must not save a copy.
    setTimeout(async () => { saving = false; show('list-view'); await refreshList(); }, 1200);
  } catch (err) {
    saving = false;
    $('messages').innerHTML = `<p class="msg-error">${esc(explainSaveError(err, user, editing))}</p>`;
    btn.disabled = false;
  }
});

/** Asks whether the empty seats really are newcomers / guests. Resolves true to save them as «Гість». */
function confirmGuests(seats: number[]): Promise<boolean> {
  const dlg = $<HTMLDialogElement>('guest-dialog');
  $('guest-seats').textContent = seats.length === 1 ? `місце ${seats[0]}` : `місця ${seats.join(', ')}`;
  return new Promise((resolve) => {
    const done = (ok: boolean) => { dlg.close(); resolve(ok); };
    $('guest-yes').onclick = () => done(true);
    $('guest-no').onclick = () => done(false);
    dlg.oncancel = (e) => { e.preventDefault(); done(false); };
    dlg.showModal();
  });
}

// ── Opening a game ────────────────────────────────────────────────────────
function openNew() {
  formOpened = true;
  editing = null;
  form = loadDraft(null, null) ?? emptyForm(form.season ?? page.defaultSeason, today());
  if (form.gameNumber === null) form.gameNumber = nextGameNumber(games, form.date, form.table);
  show('game-form'); renderAll();
}

function openExisting(g: GameDoc & { id: string }) {
  formOpened = true;
  editing = { id: g.id, updatedAtMillis: millis(g.updatedAt), createdBy: g.createdBy, host: g.host };
  const draft = loadDraft(g.id, editing.updatedAtMillis);
  const stale = !draft && store.get(draftKey(g.id)) !== null;
  if (stale) store.set(draftKey(g.id), null);
  form = draft ?? docToForm(g);
  show('game-form'); renderAll();
  if (stale) $('messages').innerHTML = '<p class="msg-warn">⚠ Гру змінили після твоєї чернетки — показано збережену версію.</p>';
}

$('new-game').addEventListener('click', openNew);
$('l-season').addEventListener('change', async (e) => {
  formOpened = true;
  form.season = Number((e.target as HTMLInputElement).value) || page.defaultSeason;
  await refreshList();
});
$('games').addEventListener('click', (e) => {
  const id = (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id;
  const g = games.find((x) => x.id === id);
  if (g) openExisting(g);
});

// ── Auth ──────────────────────────────────────────────────────────────────
$('sign-in').addEventListener('click', () => signIn().catch((e) => { $('who').textContent = explainError(e); }));
for (const id of ['sign-out', 'sign-out-2']) $(id).addEventListener('click', () => signOutUser());

onUser(async (u) => {
  if (u === null) { user = null; $('who').textContent = ''; return show('signed-out'); }
  if (u === 'not-host') { user = null; return show('not-host'); }
  user = u;
  $('who').textContent = `${u.name}${u.admin ? ' · адмін' : ''}`;
  await seasonReady; // before the list: a game must not start on the old default
  show('list-view');
  fillSeason('l-season', form.season ?? page.defaultSeason);
  void refreshSeries();
  try { await refreshList(); } catch (e) { $('games').innerHTML = `<p class="msg-error">${esc(explainError(e))}</p>`; }
  await openFromLink();
});

/** «Редагувати» on the games page: /host/?season=N&edit=<card id> opens that game once. */
async function openFromLink() {
  const q = new URLSearchParams(location.search);
  const id = q.get('edit'), season = Number(q.get('season'));
  if (!id || !season) return;
  history.replaceState(null, '', location.pathname);
  try {
    const all = season === (form.season ?? page.defaultSeason) ? games : await listSeasonGames(season);
    const g = findByCardId(all, id);
    if (g) openExisting(g);
    else $('games').insertAdjacentHTML('beforebegin', '<p class="msg-error">Цю гру не знайдено — можливо, її вже змінили або видалили.</p>');
  } catch (e) { $('games').insertAdjacentHTML('beforebegin', `<p class="msg-error">${esc(explainError(e))}</p>`); }
}

// ── Marathons / series: 10 players, a new seat for each of them every game ──
let series: Series[] = [];
let draftSeating: string[][] | null = null;
const seriesPlayers = () => [...$('s-players').querySelectorAll<HTMLInputElement>('input')].map((i) => i.value);

async function refreshSeries() {
  try { series = await listSeries(); } catch { series = []; } // rules not published yet / offline: the form still works
  $('series-list').innerHTML = series.length ? series.map((s) => `
    <div class="box s-item" data-sid="${esc(s.id)}">
      <div class="line"><b>${esc(SERIES_LABEL[s.type] ?? s.type)}</b> · ${esc(s.date)} · ${esc(s.rounds.length)} ігор
        <button class="btn sm" type="button" data-show>Розсадка</button>
        <button class="btn sm" type="button" data-subopen>Заміна</button>
        ${s.rounds.length < MAX_SERIES_GAMES ? '<button class="btn sm" type="button" data-addgame>+1 гра</button>' : ''}
        ${s.createdBy === user?.uid || user?.admin ? '<button class="btn sm" type="button" data-del>Видалити</button>' : ''}</div>
      ${s.subs?.length ? `<p class="label">Заміни: ${s.subs.map((x) => `з гри ${esc(x.from)} ${esc(x.out)} → ${esc(x.in)}`).join(' · ')}</p>` : ''}
      <div class="line s-sub" hidden>
        <label>Виходить <select data-k="out">${s.players.map((p) => `<option>${esc(p)}</option>`).join('')}</select></label>
        <label>Заходить <input data-k="in" list="names" autocomplete="off" /></label>
        <label>З гри <select data-k="from">${options(range(s.rounds.length), 1)}</select></label>
        <button class="btn sm primary" type="button" data-sub>Замінити</button>
      </div>
      <div class="s-wrap" hidden>${seatingTable(s.rounds.map((r) => r.seats))}</div>
    </div>`).join('') : '<p class="label">Ще немає.</p>';
  fillSeriesPicker();
}

function openSeries() {
  $<HTMLInputElement>('s-date').value = $<HTMLInputElement>('s-date').value || today();
  $('s-games').innerHTML = options(range(MAX_SERIES_GAMES), Number($<HTMLSelectElement>('s-games').value) || SEATS);
  if (!$('s-players').children.length) {
    $('s-players').innerHTML = Array.from({ length: SEATS }, (_, i) =>
      `<li><span class="n">${i + 1}</span><input list="names" autocomplete="off" aria-label="Гравець ${i + 1}" /></li>`).join('');
  }
  show('series-view');
  void refreshSeries();
}

/** The 10 names as the roster spells them, or why they cannot be seated. */
function checkPlayers(): { players: string[] } | { error: string } {
  const players = seriesPlayers().map((n) => canonicalName(n, aliases));
  if (players.some((n) => !n)) return { error: 'Впишіть усіх 10 гравців.' };
  if (players.some(isGuest)) return { error: 'У марафоні грають гравці з ніками, без «Гість».' };
  const dup = players.find((n, i) => players.findIndex((m) => m.toLowerCase() === n.toLowerCase()) !== i);
  return dup ? { error: `«${dup}» записаний двічі.` } : { players };
}

$('series-open').addEventListener('click', openSeries);
$('series-back').addEventListener('click', () => show('list-view'));
$('s-players').addEventListener('input', () => { draftSeating = null; $<HTMLButtonElement>('s-save').disabled = true; $('s-preview').innerHTML = ''; });
$('s-shuffle').addEventListener('click', () => {
  const r = checkPlayers();
  if ('error' in r) { $('s-msg').innerHTML = `<p class="msg-error">${esc(r.error)}</p>`; return; }
  draftSeating = seating(r.players, Number($<HTMLSelectElement>('s-games').value) || SEATS);
  $('s-msg').innerHTML = '<p class="label">Не подобається — натисни «Розсадити» ще раз.</p>';
  $('s-preview').innerHTML = `<div class="s-wrap">${seatingTable(draftSeating)}</div>`;
  $<HTMLButtonElement>('s-save').disabled = false;
});
$('s-games').addEventListener('change', () => { if (draftSeating) $('s-shuffle').click(); });
$('s-save').addEventListener('click', async () => {
  const r = checkPlayers();
  if ('error' in r || !draftSeating || !user) return;
  const btn = $<HTMLButtonElement>('s-save');
  btn.disabled = true;
  try {
    await saveSeries({ type: $<HTMLSelectElement>('s-type').value as SeriesType, date: $<HTMLInputElement>('s-date').value || today(),
      players: r.players, rounds: draftSeating.map((seats) => ({ seats })) }, user);
    draftSeating = null;
    $('s-preview').innerHTML = '';
    $('s-msg').innerHTML = '<p>Збережено. У «Новій грі» за цю дату обери гру марафону — гравці стануть на свої номери.</p>';
    await refreshSeries();
  } catch (e) {
    btn.disabled = false;
    $('s-msg').innerHTML = `<p class="msg-error">${esc(explainError(e))}</p>`;
  }
});
$('series-list').addEventListener('click', async (e) => {
  const t = e.target as HTMLElement;
  const item = t.closest<HTMLElement>('[data-sid]');
  if (!item) return;
  if (t.hasAttribute('data-show')) { const w = item.querySelector<HTMLElement>('.s-wrap')!; w.hidden = !w.hidden; }
  if (t.hasAttribute('data-subopen')) { const w = item.querySelector<HTMLElement>('.s-sub')!; w.hidden = !w.hidden; }
  if (t.hasAttribute('data-sub')) {
    const s = series.find((x) => x.id === item.dataset.sid);
    if (!s) return;
    const v = (k: string) => item.querySelector<HTMLInputElement>(`[data-k=${k}]`)!.value;
    const outgoing = v('out'), incoming = canonicalName(v('in'), aliases), from = Number(v('from'));
    try {
      if (isGuest(incoming)) throw new Error('Заходить гравець з ніком, не «Гість»');
      const next = substitute(s.rounds.map((r) => r.seats), s.players, outgoing, incoming, from);
      await updateSeries(s.id, { players: next.players, rounds: next.rounds.map((seats) => ({ seats })),
        subs: [...(s.subs ?? []), { out: outgoing, in: incoming, from }] });
      await refreshSeries();
      $('s-msg').innerHTML = `<p>Заміна: з гри ${from} ${esc(outgoing)} → ${esc(incoming)}.</p>`;
    } catch (err) {
      $('s-msg').innerHTML = `<p class="msg-error">${esc(err instanceof Error && !('code' in err) ? err.message : explainError(err))}</p>`;
    }
  }
  if (t.hasAttribute('data-addgame')) {
    const s = series.find((x) => x.id === item.dataset.sid);
    if (!s || !confirm(`Додати гру ${s.rounds.length + 1} до «${SERIES_LABEL[s.type] ?? s.type} · ${s.date}»?`)) return;
    try {
      const seats = extraRound(s.rounds.map((r) => r.seats), s.players, s.subs);
      await updateSeries(s.id, { players: s.players, rounds: [...s.rounds, { seats }], subs: s.subs });
      await refreshSeries();
      $('s-msg').innerHTML = `<p>Додано гру ${s.rounds.length + 1}. У «Новій грі» вона вже є у списку.</p>`;
    } catch (err) {
      $('s-msg').innerHTML = `<p class="msg-error">${esc(err instanceof Error && !('code' in err) ? err.message : explainError(err))}</p>`;
    }
  }
  if (t.hasAttribute('data-del') && confirm('Видалити цю розсадку? Збережені ігри залишаться.')) {
    try { await deleteSeries(item.dataset.sid!); await refreshSeries(); } catch (err) { $('s-msg').innerHTML = `<p class="msg-error">${esc(explainError(err))}</p>`; }
  }
});

/** In the game form: the marathon / series games of the form's date. */
function fillSeriesPicker() {
  const here = series.filter((s) => s.date === form.date);
  $('f-series-wrap').hidden = !here.length;
  // «Позначка» only on an event day, or when the game already has one (so it can still be edited or cleared).
  $('f-label-wrap').hidden = !here.length && !form.label?.trim();
  $('f-series').innerHTML = '<option value="">—</option>' + here.flatMap((s) => s.rounds.map((_, g) =>
    `<option value="${esc(s.id)}:${g + 1}"${form.label === seriesGameLabel(s.type, g + 1) ? ' selected' : ''}>${esc(seriesGameLabel(s.type, g + 1))}</option>`)).join('');
}

/** Puts the chosen game's players on their seats and labels the game; roles and points stay as they are. */
function applySeriesGame(v: string) {
  const [id, n] = v.split(':');
  const s = series.find((x) => x.id === id);
  const seats = s?.rounds[Number(n) - 1]?.seats;
  if (!s || !seats) return;
  seats.forEach((p, i) => { if (form.seats[i]) form.seats[i].player = p; });
  form.label = seriesGameLabel(s.type, Number(n));
  $<HTMLInputElement>('f-label').value = form.label;
  renderSeats();
  changed();
}
