// /marathons/ event panels; the page recomputes the last two days in the browser from live-games.ts.
import type { Marathon } from './marathons';

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const pts = (v: number) => v.toFixed(2).replace(/\.?0+$/, '') || '0';
const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const KIND_ID: Record<string, string> = { 'Марафон': 'marathon', 'Серія': 'series', 'Мінікап': 'minicap' };
export const eventId = (m: Marathon) => `${KIND_ID[m.kind] ?? 'marathon'}-${m.date}`;

/** One event panel; the build and the live update render the same markup. who: slug + name → link HTML. */
export function marathonHtml(m: Marathon, who: (slug: string | undefined, name: string) => string, gamesUrl: string): string {
  const prizes = m.prizes.map((p, i) => `<li class="p${i + 1}"><span class="place display">${i + 1}</span><span class="who">${
    p.players.map((x) => who(x.slug, x.name)).join(' / ')}</span><span class="pts display">${pts(p.total)}</span></li>`).join('');
  const rows = m.standings.map((r, i) => `<tr${i < 3 ? ' class="top"' : ''}><td class="n">${i + 1}</td><td>${who(r.slug, r.name)}</td>${
    [r.games, r.wins, pts(r.add), pts(r.bm), pts(r.pr), pts(r.minus), r.firstKilled, pts(r.ci)].map((v) => `<td class="n">${v}</td>`).join('')
  }<td class="n strong">${pts(r.total)}</td></tr>`).join('');
  return `<section class="panel ev" data-ev="${esc(eventId(m))}"><header><h2>${esc(m.kind)} · ${esc(fmt(m.date))}</h2>
<span class="note">${m.games} ігор · сезон ${m.season}</span><div class="actions"><a href="${esc(gamesUrl)}">Ігри сезону</a></div></header>
<div class="body"><h3 class="label prize-h">Призові місця</h3><ol class="prizes">${prizes}</ol>
<div class="scroll" id="${esc(eventId(m))}"><table class="t"><thead><tr><th class="n">#</th><th>Гравець</th><th class="n">Ігри</th><th class="n">Перемоги</th>
<th class="n" title="Додаткові бали від ведучого + автоматичні (АД)">Доп</th>
<th class="n" title="${esc(m.autoLabel)} — бали першого вбитого">${esc(m.autoLabel)}</th>
<th class="n" title="Додаткові бали за протокол">Протокол</th>
<th class="n" title="Штрафи, разом зі штрафами за протокол">Мінус</th>
<th class="n" title="Скільки разів убили першим">Вбили першим</th>
<th class="n" title="Компенсація за перший відстріл, як у сезонному рейтингу; у «Бали» не входить">СІ</th>
<th class="n">Бали</th></tr></thead><tbody>${rows}</tbody></table></div></div></section>`;
}
