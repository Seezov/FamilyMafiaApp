// One game card for /season/N/games/ (styles/game-card.css). The build and the live update render the same markup.
import { bestSeats, dayLabel, fmtPts, tableGroups } from './games';
import { GAMES, ukWord } from './format';
import { esc, type LiveDirectory } from './live-games';
import { href, playerHref } from './url';
import type { ColorGuess, GameEntry, GameSeat } from './types';

/** slug + name as written → link HTML (PlayerName's markup). */
export type Who = (slug: string, name: string) => string;

/** PlayerName.astro as a string: shown = profile nick or the name, avatar = profile picture path. */
export const playerLinkHtml = (slug: string, name: string, shown: string, avatar?: string) =>
  `<a class="pn" href="${esc(playerHref(slug))}"${shown !== name ? ` title="${esc(name)}"` : ''}>${avatar
    ? `<img src="${esc(href(avatar))}" alt="" width="28" height="28" loading="lazy" decoding="async" />` : ''}${esc(shown)}</a>`;

/** The browser side of whoBuild (live-dir.ts): the same link from the embedded directory. */
export const whoLive = (dir: LiveDirectory): Who => (slug, name) => {
  const [shown, avatar] = dir.people[slug] ?? [name];
  return playerLinkHtml(slug, name, shown, avatar);
};

const roleLabel: Record<string, string> = { civilian: 'Мирний', sheriff: 'Шериф', mafia: 'Мафія', don: 'Дон' };
const resultLabel = { city: 'Місто', mafia: 'Мафія', unrated: 'Не рейтинг' } as const;
type Col = 'fouls' | 'won' | 'add' | 'ad' | 'bm' | 'pen' | 'prAdd' | 'prPen';

const chip = (c: ColorGuess) => `<span class="seatno ${c.black ? 'black' : 'red'}" title="${c.black ? 'чорний' : 'червоний'}">${esc(c.seat)}</span>`;

export function gameCardHtml(g: GameEntry, autoLabel: string, who: Who): string {
  const cols: { k: Col; label: string; tip: string }[] = [
    { k: 'fouls', label: 'Фоли', tip: 'Фоли' },
    { k: 'won', label: 'Бал', tip: '1 за перемогу' },
    { k: 'add', label: 'Доп', tip: 'Додаткові бали від ведучого' },
    { k: 'ad', label: 'АД', tip: 'Автоматичні додаткові бали' },
    { k: 'bm', label: autoLabel, tip: `${autoLabel} — бали першого вбитого` },
    { k: 'pen', label: 'Штраф', tip: 'Штраф' },
    { k: 'prAdd', label: 'ПрДод', tip: 'Додаткові бали за протокол' },
    { k: 'prPen', label: 'ПрШтраф', tip: 'Штраф за протокол' },
  ];
  const shown = cols.filter((c) => g.seats.some((s) => s[c.k] !== undefined));
  const cell = (s: GameSeat, k: Col) => (k === 'won' ? (s.won ? '1' : '') : k === 'fouls' ? (s.fouls ? String(s.fouls) : '') : fmtPts(s[k]));
  const tone = (s: GameSeat, k: Col) => {
    const v = k === 'won' || k === 'fouls' ? undefined : s[k];
    return v === undefined || v === 0 ? '' : v > 0 ? ' tone-pos' : ' tone-neg';
  };
  const seatName = (n: number) => esc(g.seats[n - 1]?.player ?? '—');
  const keys = g.seats.map((s) => s.key).filter(Boolean).join('|');
  const best = g.result === 'unrated' ? [] : bestSeats(g.seats);
  const role = (r: string) => esc(roleLabel[r] ?? r);

  const summary = `<summary><span class="n display">#${esc(g.n)}</span><span class="res r-${esc(g.result)}">${resultLabel[g.result]}</span>`
    + `<span class="col host"><span class="cap">Ведучий</span><span class="strong">${esc(g.host ?? '—')}</span></span>`
    + (g.label ? `<span class="tag">${esc(g.label)}</span>` : '')
    + g.seats.filter((s) => s.key).map((s) => `<span class="pick" data-k="${esc(s.key)}" hidden><span class="dot d-${esc(s.role)}"></span>${role(s.role)} · ${fmtPts(s.total) || '0'}</span>`).join('')
    + (best.length ? `<span class="col best"><span class="cap">${best.length > 1 ? 'Кращі гравці' : 'Кращий гравець'}</span><span><span class="strong">${
      esc(best.map((s) => s.player).join(', '))}</span> <span class="tone-pos strong">${fmtPts(best[0].total)}</span></span></span>` : '')
    + '<span class="chev" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></svg></span></summary>';

  const table = `<div class="scroll"><table><thead><tr><th class="num">#</th><th>Гравець</th><th>Роль</th>${
    shown.map((c) => `<th class="num" title="${esc(c.tip)}">${esc(c.label)}</th>`).join('')
  }<th class="num" title="Сума колонок (без доповнення СІ)">Разом</th></tr></thead><tbody>${
    g.seats.map((s) => `<tr${s.won ? ' class="won"' : ''}><td class="num seat">${esc(s.n)}</td><td class="player">${
      s.player ? (s.slug ? who(s.slug, s.player) : esc(s.player)) : '—'}</td><td><span class="role r-${esc(s.role)}">${role(s.role)}</span></td>${
      shown.map((c) => `<td class="num${tone(s, c.k)}">${cell(s, c.k)}</td>`).join('')}<td class="num total">${fmtPts(s.total)}</td></tr>`).join('')
  }</tbody></table></div>`;

  const facts = [
    g.firstKilled ? `<div class="fact"><div class="cap" title="Перший убитий">Перший убитий</div><div><span class="seatno">${esc(g.firstKilled)}</span> ${seatName(g.firstKilled)}</div></div>` : '',
    g.bestMove ? `<div class="fact"><div class="cap" title="Кращий хід">${esc(autoLabel)}</div><div class="chips">${
      g.bestMove.map((n) => `<span class="seatno">${esc(n)}</span>`).join('')}${g.bestMovePoints !== undefined ? `<span class="strong">${fmtPts(g.bestMovePoints)}</span>` : ''}</div></div>` : '',
    g.supportFive ? `<div class="fact"><div class="cap">Опорна 5</div><div class="chips">${g.supportFive.map(chip).join('')}</div></div>` : '',
    g.protocol ? `<div class="fact wide"><div class="cap">Протокол</div><ol class="proto">${g.protocol.map((p) => `<li><span class="seatno">${esc(p.killed)}</span> ${
      seatName(p.killed)}${p.version ? `<span class="muted"> · шериф ${esc(p.version)}</span>` : ''}${
      p.colors.length ? `<span class="chips inline">${p.colors.map(chip).join('')}</span>` : ''}</li>`).join('')}</ol></div>` : '',
  ].join('');
  const comments = g.comments ? `<ul class="comments">${g.comments.map((c) => `<li>${c.seats.length ? `<b>${esc(c.seats.join(', '))} — </b>` : ''}<span>${esc(c.text)}</span></li>`).join('')}</ul>` : '';

  return `<details class="game" id="${esc(g.id)}" data-keys="${esc(keys)}" data-host="${esc(g.host ?? '')}" data-result="${esc(g.result)}">${summary}`
    + `<div class="body">${table}${facts ? `<div class="facts">${facts}</div>` : ''}${comments}`
    + `<button type="button" class="copy" data-id="${esc(g.id)}">Скопіювати посилання</button></div></details>`;
}

/** One evening on /season/N/games/. live: games read from Firestore after the last build. */
export function dayHtml(d: { date: string | null; games: GameEntry[] }, autoLabel: string, who: Who, live = false): string {
  const won = (r: string) => d.games.filter((g) => g.result === r).length;
  return `<section class="day"${d.date ? ` data-date="${esc(d.date)}"` : ''}><header><h2>${esc(dayLabel(d.date))}</h2>`
    + `<span class="muted"><span class="day-count">${d.games.length}</span> <span class="day-unit">${ukWord(d.games.length, GAMES)}</span></span>`
    + (live ? '<span class="live" title="Щойно збережені ігри; таблиця сезону оновиться після перебудови сайту">Наживо</span>' : '')
    + `<span class="score" title="Перемоги міста / мафії"><span class="sc c">Місто <span class="n-city">${won('city')}</span></span>`
    + `<span class="sc m">Мафія <span class="n-mafia">${won('mafia')}</span></span></span></header>`
    + tableGroups(d.games).map(({ table, games }) => `<div class="table-group">${table !== null ? `<h3>Стіл ${table}</h3>` : ''}${
      games.map((g) => gameCardHtml(g, autoLabel, who)).join('')}</div>`).join('')
    + '</section>';
}
