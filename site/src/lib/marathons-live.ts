// /marathons/ without a site rebuild: the page reads the recent games from Firestore (public read) and recomputes
// the standings in the browser. Seat points follow games_export.dart + firestore_games.dart (no АД on /host/ games).
import { supportFivePoints } from './hosting/points';
import type { Role } from './hosting/types';
import type { Marathon } from './marathons';
import type { GameEntry, GameSeat, GamesData } from './types';

type RestValue = { stringValue?: string; integerValue?: string; doubleValue?: number; booleanValue?: boolean; nullValue?: null;
  arrayValue?: { values?: RestValue[] }; mapValue?: { fields?: Record<string, RestValue> } };

const value = (v: RestValue | undefined): unknown => {
  if (!v) return undefined;
  if (v.stringValue !== undefined) return v.stringValue;
  if (v.integerValue !== undefined) return Number(v.integerValue);
  if (v.doubleValue !== undefined) return v.doubleValue;
  if (v.booleanValue !== undefined) return v.booleanValue;
  if (v.arrayValue) return (v.arrayValue.values ?? []).map(value);
  if (v.mapValue) return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, value(x)]));
  return undefined;
};

const ROLE: Record<string, string> = { 'Мирний': 'civilian', 'Шериф': 'sheriff', 'Мафія': 'mafia', 'Дон': 'don' };
const black = (r: string) => r === 'Мафія' || r === 'Дон';
const r2 = (v: number) => Math.round(v * 100) / 100;
const opt = (v: number) => (v === 0 ? undefined : r2(v));

interface Doc { season: number; date: string; table: number; gameNumber: number; label?: string; result: string; firstKilled?: number;
  supportFive?: number[]; seats: { player: string; role: string; additional?: number; penalty?: number;
    protocolAdditional?: number; protocolPenalty?: number }[] }

/** Firestore runQuery response → one GamesData per season, marathon/series games only. slugOf: lowercased name → slug. */
export function liveSeasons(json: unknown, slugOf: Map<string, string>, autoLabel: string): GamesData[] {
  const docs = ((json as { document?: { fields?: Record<string, RestValue> } }[]) ?? [])
    .flatMap((r) => (r?.document ? [value({ mapValue: { fields: r.document.fields } }) as Doc] : []))
    // Rendered into HTML: the same shape the Firestore rules enforce, checked again here.
    .filter((d) => Array.isArray(d.seats) && d.seats.length === 10 && /^\d{4}-\d{2}-\d{2}$/.test(String(d.date)) && d.label
      && [d.season, d.table, d.gameNumber].every(Number.isInteger) && d.seats.every((s) => typeof s?.player === 'string'))
    .sort((a, b) => a.date.localeCompare(b.date) || a.table - b.table || a.gameNumber - b.gameNumber);
  const bySeason = new Map<number, Map<string, GameEntry[]>>();
  for (const [i, d] of docs.entries()) {
    const roles = d.seats.map((s) => s.role);
    const fk = d.firstKilled ?? 0;
    const seats = d.seats.map((s, k): GameSeat => {
      const name = s.player.trim();
      const slug = slugOf.get(name.toLowerCase());
      const won = d.result !== 'unrated' && (d.result === 'mafia') === black(s.role);
      const bm = fk === k + 1 ? supportFivePoints(d.supportFive ?? [], roles as Role[]) : 0;
      const total = (won ? 1 : 0) + (s.additional ?? 0) + bm + (s.penalty ?? 0) + (s.protocolAdditional ?? 0) + (s.protocolPenalty ?? 0);
      return { n: k + 1, player: name, slug, key: slug, role: ROLE[s.role] ?? s.role, won: won || undefined,
        add: opt(s.additional ?? 0), bm: fk === k + 1 ? opt(bm) : undefined, pen: opt(s.penalty ?? 0),
        prAdd: opt(s.protocolAdditional ?? 0), prPen: opt(s.protocolPenalty ?? 0), total: opt(total) };
    });
    const days = bySeason.get(d.season) ?? new Map<string, GameEntry[]>();
    days.set(d.date, [...(days.get(d.date) ?? []), { id: `live${i}`, n: d.gameNumber, table: d.table, label: d.label,
      result: d.result as GameEntry['result'], seats, firstKilled: fk || undefined }]);
    bySeason.set(d.season, days);
  }
  return [...bySeason].map(([season, days]) => ({ season, autoLabel, players: [], hosts: [],
    days: [...days].map(([date, games]) => ({ date, games })) }));
}

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const pts = (v: number) => v.toFixed(2).replace(/\.?0+$/, '') || '0';
const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const eventId = (m: Marathon) => `${m.kind === 'Серія' ? 'series' : 'marathon'}-${m.date}`;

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
