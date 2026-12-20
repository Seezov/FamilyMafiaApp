// Games saved on /host/ reach the built pages only at the next rebuild. Pages read the last two days from Firestore
// (public read) and rebuild those games in the browser, in the export's shape (games_export.dart + firestore_games.dart;
// /host/ games have no АД and no «кращий хід» seats).
import { supportFivePoints } from './hosting/points';
import type { Role } from './hosting/types';
import { isGuest } from './hosting/validate';
import type { ColorGuess, GameEntry, GameSeat, GamesData } from './types';

/** Built into the page: every site player's name and alias → slug, and slug → [display name, avatar url]. */
export interface LiveDirectory { slugOf: Record<string, string>; people: Record<string, [string, string?]>; autoLabel: string }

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

/** Kyiv date `days` ago, yyyy-mm-dd. */
export const kyivDate = (days = 0) => new Date(Date.now() - days * 86400e3).toLocaleDateString('sv-SE', { timeZone: 'Europe/Kyiv' });

/** Firestore runQuery: games dated `since` or later. */
export async function fetchGamesSince(projectId: string, since: string): Promise<unknown> {
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:runQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'games' }],
      where: { fieldFilter: { field: { fieldPath: 'date' }, op: 'GREATER_THAN_OR_EQUAL', value: { stringValue: since } } } } }),
  });
  return r.ok ? r.json() : [];
}

const ROLE: Record<string, string> = { 'Мирний': 'civilian', 'Шериф': 'sheriff', 'Мафія': 'mafia', 'Дон': 'don' };
const black = (r: string) => r === 'Мафія' || r === 'Дон';
/** Rendered into HTML: anything but a finite number counts as 0. */
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const opt = (v: number) => (v === 0 ? undefined : Math.round(v * 100) / 100);
const colors = (signed: number[]): ColorGuess[] => signed.map((c) => ({ seat: Math.abs(c), black: c < 0 }));

interface Doc { season: number; date: string; table: number; gameNumber: number; host?: string; label?: string; result: string;
  firstKilled?: number; supportFive?: number[]; protocol?: { slot: number; version?: number | null; color?: { slot: number; black: boolean } | null }[];
  comments?: { slot?: number; text?: string }[];
  seats: { player: string; role: string; fouls?: number; additional?: number; penalty?: number; protocolAdditional?: number; protocolPenalty?: number }[] }

/** runQuery response → one GamesData per season, days and per-table numbering as the export makes them. */
export function liveSeasons(json: unknown, dir: Pick<LiveDirectory, 'slugOf' | 'autoLabel'>): GamesData[] {
  const docs = (Array.isArray(json) ? json as { document?: { fields?: Record<string, RestValue> } }[] : [])
    .flatMap((r) => (r?.document ? [value({ mapValue: { fields: r.document.fields } }) as Doc] : []))
    // Rendered into HTML: the same shape the Firestore rules enforce, checked again here.
    .filter((d) => Array.isArray(d.seats) && d.seats.length === 10 && /^\d{4}-\d{2}-\d{2}$/.test(String(d.date))
      && [d.season, d.table, d.gameNumber].every(Number.isInteger) && d.seats.every((s) => typeof s?.player === 'string' && typeof s.role === 'string'))
    .sort((a, b) => a.date.localeCompare(b.date) || a.table - b.table || a.gameNumber - b.gameNumber);
  const bySeason = new Map<number, Map<string, GameEntry[]>>();
  const counter = new Map<string, number>();
  for (const d of docs) {
    const roles = d.seats.map((s) => s.role);
    const fk = Number.isInteger(d.firstKilled) && d.firstKilled! >= 1 && d.firstKilled! <= 10 ? d.firstKilled! : 0;
    const bmPts = fk ? supportFivePoints(d.supportFive ?? [], roles as Role[]) : 0;
    const seats = d.seats.map((s, k): GameSeat => {
      const name = s.player.trim();
      const guest = isGuest(name);
      const slug = guest ? undefined : dir.slugOf[name.toLowerCase()];
      const won = !guest && d.result !== 'unrated' && (d.result === 'mafia') === black(s.role);
      const bm = fk === k + 1 ? bmPts : 0;
      const [add, pen, prAdd, prPen] = [s.additional, s.penalty, s.protocolAdditional, s.protocolPenalty].map(num);
      const total = (won ? 1 : 0) + add + bm + pen + prAdd + prPen;
      return { n: k + 1, player: guest ? undefined : name, slug, key: guest ? undefined : slug ?? name, role: ROLE[s.role] ?? s.role,
        fouls: Number.isInteger(s.fouls) && s.fouls! > 0 ? s.fouls : undefined, won: won || undefined, add: opt(add),
        bm: fk === k + 1 ? opt(bm) : undefined, pen: opt(pen), prAdd: opt(prAdd), prPen: opt(prPen), total: opt(total) };
    });
    const tk = `${d.date}|${d.table}`;
    const n = (counter.get(tk) ?? 0) + 1;
    counter.set(tk, n);
    const comments = (d.comments ?? []).filter((c) => typeof c?.text === 'string' && c.text.trim())
      .map((c) => ({ seats: Number.isInteger(c.slot) && c.slot! >= 1 && c.slot! <= 10 ? [c.slot!] : [], text: c.text!.trim() }));
    const protocol = (d.protocol ?? []).filter((p) => Number.isInteger(p?.slot)).map((p) => ({
      killed: p.slot, version: Number.isInteger(p.version) ? p.version! : undefined,
      colors: p.color && Number.isInteger(p.color.slot) ? colors([p.color.black === true ? -p.color.slot : p.color.slot]) : [] }));
    const support = (d.supportFive ?? []).filter(Number.isInteger);
    const game: GameEntry = {
      id: `g-${d.date}-${d.table}-${n}`, n, table: d.table, label: d.label?.trim() || undefined, host: d.host?.trim() || undefined,
      result: (['city', 'mafia'].includes(d.result) ? d.result : 'unrated') as GameEntry['result'], seats,
      firstKilled: fk || undefined, bestMovePoints: fk ? opt(bmPts) : undefined,
      supportFive: support.length ? colors(support) : undefined, protocol: protocol.length ? protocol : undefined,
      comments: comments.length ? comments : undefined,
    };
    const days = bySeason.get(d.season) ?? new Map<string, GameEntry[]>();
    days.set(d.date, [...(days.get(d.date) ?? []), game]);
    bySeason.set(d.season, days);
  }
  return [...bySeason].map(([season, days]) => ({ season, autoLabel: dir.autoLabel, players: [], hosts: [],
    days: [...days].map(([date, games]) => ({ date, games })) }));
}

export const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

