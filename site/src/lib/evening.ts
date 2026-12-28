// «Останній ігровий вечір» on the season page: the evening's games and each player's points that evening.
// The build and the live update (live-games.ts) render the same markup (styles/evening.css).
import { GAMES, ukCount } from './format';
import type { Who } from './game-card';
import { bestSeats, fmtPts } from './games';
import { esc } from './live-games';
import type { GameEntry } from './types';

const MONTHS_GEN = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const dayTitle = (d: string) => { const [, m, dd] = d.split('-').map(Number); return `${dd} ${MONTHS_GEN[m - 1]}`; };
const resultLabel = { city: 'Місто', mafia: 'Мафія', unrated: 'Не рейтинг' } as const;

export interface EveningRow { key: string; slug?: string; name: string; games: number; wins: number; add: number; total: number }

/** Points per player over the evening's games (the seats' «Разом» summed), best first; ties go to more Доп (+ АД), then wins. Guests are left out. */
export function eveningRows(games: GameEntry[]): EveningRow[] {
  const rows = new Map<string, EveningRow>();
  for (const g of games) for (const s of g.seats) {
    if (!s.key || !s.player) continue;
    const r = rows.get(s.key) ?? { key: s.key, slug: s.slug, name: s.player, games: 0, wins: 0, add: 0, total: 0 };
    r.games++;
    if (s.won) r.wins++;
    r.add = Math.round((r.add + (s.add ?? 0) + (s.ad ?? 0)) * 100) / 100;
    r.total = Math.round((r.total + (s.total ?? 0)) * 100) / 100;
    rows.set(s.key, r);
  }
  return [...rows.values()].sort((a, b) => b.total - a.total || b.add - a.add || b.wins - a.wins || a.name.localeCompare(b.name, 'uk'));
}

/** allUrl: the season's games page; allLabel: its link text. live: games read after the last build. */
export function eveningHtml(day: { date: string; games: GameEntry[] }, allUrl: string, allLabel: string, who: Who, live = false): string {
  const games = day.games.map((g) => {
    const b = bestSeats(g.seats);
    return `<li><a href="${esc(allUrl)}#${esc(g.id)}"><span class="g-n display">#${esc(g.n)}</span><span class="g-res r-${esc(g.result)}">${resultLabel[g.result]}</span>`
      + `<span class="g-col g-host"><span class="muted small">Ведучий</span><span class="strong">${esc(g.host ?? '—')}</span></span>`
      + (b.length && g.result !== 'unrated' ? `<span class="g-col g-best"><span class="muted small">${b.length > 1 ? 'Кращі гравці' : 'Кращий гравець'}</span><span><span class="strong">${
        esc(b.map((s) => s.player).join(', '))}</span> <span class="tone-pos strong">${fmtPts(b[0].total)}</span></span></span>` : '')
      + '</a></li>';
  }).join('');
  const rows = eveningRows(day.games).map((r, i) => `<tr><td class="n">${i + 1}</td><td>${r.slug ? who(r.slug, r.name) : esc(r.name)}</td>`
    + `<td class="n">${r.games}</td><td class="n">${r.wins}</td><td class="n strong">${fmtPts(r.total) || '0'}</td></tr>`).join('');
  return `<section class="panel evening"><header><h2>Останній ігровий вечір · ${esc(dayTitle(day.date))}</h2>`
    + (live ? '<span class="live" title="Щойно збережені ігри; таблиця сезону оновиться після перебудови сайту">Наживо</span>' : '')
    + `<div class="actions"><a class="all-link" href="${esc(allUrl)}">${esc(allLabel)} →</a></div></header>`
    + `<div class="body"><ul class="games">${games}</ul>`
    + `<h3 class="label pts-h">Бали за вечір · ${ukCount(day.games.length, GAMES)}</h3>`
    + `<div class="scroll"><table class="t"><thead><tr><th class="n">#</th><th>Гравець</th><th class="n">Ігри</th><th class="n">Перемоги</th>`
    + `<th class="n" title="Сума «Разом» за ігри вечора">Бали</th></tr></thead><tbody>${rows}</tbody></table></div></div></section>`;
}
