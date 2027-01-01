import { filtersToSearch, initialView, matchesFilters, parseFilters, type GameFilters } from '../lib/games';
import { GAMES, ukCount, ukWord } from '../lib/format';
import type { LiveDirectory } from '../lib/live-games';
import { ADMIN_FLAG, HOST_FLAG } from '../lib/admin-flag';
import { canEditCard, editHref } from '../lib/hosting/edit-link';

const players: { name: string; key: string }[] = JSON.parse(document.getElementById('games-players')!.textContent!);
let games = [...document.querySelectorAll<HTMLDetailsElement>('details.game')];
const input = document.getElementById('f-player') as HTMLInputElement;
const host = document.getElementById('f-host') as HTMLSelectElement;
const count = document.getElementById('count')!;

const keysOf = (g: HTMLElement) => (g.dataset.keys ?? '').split('|').filter(Boolean);
const matches = (g: HTMLElement, f: GameFilters) => matchesFilters(keysOf(g), g.dataset.host || undefined, f);

function apply(f: GameFilters) {
  let shown = 0;
  for (const g of games) {
    const ok = matches(g, f);
    g.hidden = !ok;
    if (ok) shown++;
    for (const p of g.querySelectorAll<HTMLElement>('.pick')) p.hidden = p.dataset.k !== f.player;
  }
  for (const group of document.querySelectorAll<HTMLElement>('.table-group, .day')) {
    const visible = group.querySelectorAll<HTMLElement>('details.game:not([hidden])');
    const n = visible.length;
    const won = (r: string) => [...visible].filter((g) => g.dataset.result === r).length;
    const nc = group.querySelector('.n-city'), nm = group.querySelector('.n-mafia');
    if (nc) nc.textContent = String(won('city'));
    if (nm) nm.textContent = String(won('mafia'));
    group.hidden = n === 0;
    const c = group.querySelector('.day-count');
    if (c) {
      c.textContent = String(n);
      const u = group.querySelector('.day-unit');
      if (u) u.textContent = ukWord(n, GAMES);
    }
  }
  count.textContent = ukCount(shown, GAMES);
  input.value = players.find((p) => p.key === f.player)?.name ?? '';
  host.value = f.host ?? '';
}

function current(): GameFilters {
  const p = players.find((x) => x.name.toLowerCase() === input.value.trim().toLowerCase());
  return { player: p?.key ?? null, host: host.value || null };
}

function update() {
  const f = current();
  history.replaceState(null, '', location.pathname + filtersToSearch(f) + location.hash);
  apply(f);
}

input.addEventListener('change', update);
host.addEventListener('change', update);

const view = initialView(location.hash, parseFilters(location.search), (id, f) => {
  const g = document.getElementById(id);
  return !!g && matches(g, f);
});
apply(view.filters);
if (view.open) {
  const g = document.getElementById(view.open) as HTMLDetailsElement | null;
  if (g) { g.open = true; g.scrollIntoView({ block: 'start' }); }
  history.replaceState(null, '', location.pathname + filtersToSearch(view.filters) + location.hash);
}

// «Редагувати» for the signed-in host's games (flags set by the Firebase pages; /host/ and the rules check again).
function addEditLinks() {
  let me: { host: string | null; admin: boolean };
  try { me = { host: localStorage.getItem(HOST_FLAG), admin: localStorage.getItem(ADMIN_FLAG) === '1' }; } catch { return; }
  const season = Number(document.querySelector<HTMLElement>('.days')?.dataset.season);
  for (const g of games) {
    const copy = g.querySelector<HTMLElement>('button.copy');
    if (!copy || copy.nextElementSibling?.classList.contains('edit') || !canEditCard(me, g.dataset.host || undefined, season)) continue;
    copy.insertAdjacentHTML('afterend', `<a class="copy edit" href="${editHref(import.meta.env.BASE_URL.replace(/\/?$/, '/'), season, g.id)}">Редагувати</a>`);
  }
}
addEditLinks();

// live-games.ts adds the evenings saved after the build: filter them like the rest.
async function addLive() {
  const el = document.getElementById('games-live');
  if (!el) return;
  const { firebaseConfig } = await import('../lib/hosting/firebase-config');
  const { fetchGamesSince, kyivDate, liveSeasons } = await import('../lib/live-games');
  const { dayHtml, whoLive } = await import('../lib/game-card');
  const dir = JSON.parse(el.textContent!) as LiveDirectory & { season: number };
  const data = liveSeasons(await fetchGamesSince(firebaseConfig.projectId, kyivDate(1)), dir).find((d) => d.season === dir.season);
  if (!data) return;
  const list = document.querySelector('.days')!;
  for (const d of data.days) { // oldest first, so the newest ends on top
    const html = dayHtml(d, dir.autoLabel, whoLive(dir), true);
    const old = list.querySelector(`.day[data-date="${d.date}"]`);
    if (old) old.outerHTML = html;
    else list.insertAdjacentHTML('afterbegin', html);
  }
  games = [...document.querySelectorAll<HTMLDetailsElement>('details.game')];
  addEditLinks();
  apply(current());
}
addLive().catch(() => { /* offline: the built games stay */ });

document.addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button.copy');
  if (!b) return;
  const url = `${location.origin}${location.pathname}#${b.dataset.id}`;
  try { await navigator.clipboard.writeText(url); b.textContent = 'Скопійовано'; } catch { location.hash = b.dataset.id!; }
  setTimeout(() => (b.textContent = 'Скопіювати посилання'), 1500);
});
