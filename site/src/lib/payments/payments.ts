// Debts for club evenings (/payments/). Pure: the page and a future Telegram bot share it.
// A player is charged once per game day they sat in at least one game; the price rules are the
// club's (see chargeFor). Debt = opening balance + unpaid of evenings from config.fromDate − payment records.

import { playerKey } from '../profiles/core';

export const EVENT_TYPES = {
  marathon: 'Марафон', series: 'Серія', minicap: 'Мінікап', bigcap: 'Бігкап', tournament: 'Турнір',
} as const;
export type EventType = keyof typeof EVENT_TYPES;
export const isEventType = (v: unknown): v is EventType => typeof v === 'string' && v in EVENT_TYPES;

export const FULL = 'Повна';
export const ORGANIZER = 'Організатор';
/** Price of each non-full status; «Повна» costs the weekday price. */
export const DEFAULT_STATUSES: Record<string, number> = { 'С/Ш': 100, 'Переселенець': 50, [ORGANIZER]: 0, 'С/Ш_new': 0, 'Військовий': 0 };

export interface Prices {
  /** ISO weekday '1' (Mon) … '7' (Sun) → price of an ordinary evening («Повна» status). */
  weekday: Record<string, number>;
  /** Status → price of an ordinary evening. */
  statuses: Record<string, number>;
  single: number;
  events: Partial<Record<EventType, number>>;
}
export interface PaymentsConfig {
  prices: Prices;
  /** What the organizer is paid per player who sat 2+ games (half for a single-game player). */
  orgPerPlayer: number;
  /** Player → status name; no entry = «Повна». */
  statuses: Record<string, string>;
  /** Names offered in the organizer picker. */
  organizers: string[];
  /** Player → opening balance. */
  opening: Record<string, number>;
  /** YYYY-MM-DD the ledger starts from; '' = no limit. */
  fromDate: string;
  /** Player → Telegram handle, for the reminder bot. */
  telegram: Record<string, string>;
}
export const DEFAULT_CONFIG: PaymentsConfig = {
  prices: { weekday: { 1: 150, 2: 150, 3: 150, 4: 150, 5: 150, 6: 200, 7: 150 }, statuses: DEFAULT_STATUSES, single: 50, events: {} },
  orgPerPlayer: 20, statuses: {}, organizers: [], opening: {}, fromDate: '', telegram: {},
};

/** Per-evening facts about one player. due/status/games freeze the price when the evening was closed. */
export interface Mark {
  cash?: number; card?: number; subscription?: boolean;
  /** Non-empty reason: the player owes nothing and brings no income. */
  free?: string;
  receiver?: string; russian?: boolean; amount?: number; status?: string; due?: number;
  /** Games the frozen due was priced for; when the player's count changes the due no longer holds. */
  games?: number;
}
/** eventType: null = take it from the tournament list, 'none' = an ordinary evening. */
export interface DayDoc { date: string; eventType: EventType | 'none' | null; eventPrice?: number; organizer?: string; marks: Record<string, Mark> }
export type PayMethod = 'cash' | 'card';
export const isPayMethod = (v: unknown): v is PayMethod => v === 'cash' || v === 'card';
/** An old-debt repayment. `method` is absent on records made before stage 2a (they stay out of the cash balance). */
export interface PaymentRecord { id: string; player: string; amount: number; date: string; note: string; byEmail: string; method?: PayMethod }
/** One rated game; player names are already resolved to roster names. */
export interface PlayedGame { season: number; date: string; host: string; players: string[] }

export interface Charge { amount: number; status: string; notes: string[]; warning?: string }

/** ISO weekday of a YYYY-MM-DD date: 1 = Monday … 7 = Sunday. */
export function weekday(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7;
}

/**
 * One player's due for one evening, first rule wins: a set amount; a frozen due; a special evening
 * with a price (no discounts); one game = the single price unless the status price is lower; the status price («Повна» = weekday).
 * Playing in Russian doubles it, except a set amount or a frozen due. A frozen due priced for another game count is
 * ignored (re-priced with the frozen status) and warned about.
 */
export function chargeFor(o: { date: string; games: number; player: string; cfg: PaymentsConfig; eventType: EventType | null; eventPrice?: number; mark?: Mark }): Charge {
  const { cfg, mark = {} } = o;
  const status = mark.status ?? cfg.statuses[o.player] ?? FULL;
  if (mark.amount !== undefined) return { amount: mark.amount, status, notes: ['сума вручну'] };
  const gamesChanged = mark.due !== undefined && mark.games !== undefined && mark.games !== o.games;
  if (mark.due !== undefined && !gamesChanged) return { amount: mark.due, status, notes: ['зафіксовано'] };
  const weekdayPrice = cfg.prices.weekday[String(weekday(o.date))] ?? 0;
  const notes: string[] = [];
  let amount: number;
  let warning: string | undefined;
  const evPrice = o.eventType ? o.eventPrice ?? cfg.prices.events[o.eventType] : undefined;
  if (o.eventType && evPrice !== undefined) {
    amount = evPrice;
    notes.push(EVENT_TYPES[o.eventType]);
  } else {
    if (o.eventType) warning = `ціну «${EVENT_TYPES[o.eventType]}» не задано — рахую як звичайний вечір`;
    const statusPrice = status === FULL ? weekdayPrice : cfg.prices.statuses[status] ?? weekdayPrice;
    // One game never costs more than the status's evening (Організатор / С/Ш_new / Військовий stay 0).
    if (o.games === 1 && cfg.prices.single < statusPrice) { amount = cfg.prices.single; notes.push('1 гра'); }
    else {
      amount = statusPrice;
      if (status !== FULL) notes.push(status);
    }
  }
  if (mark.russian) { amount *= 2; notes.push('російською ×2'); }
  if (gamesChanged) warning = [warning, `кількість ігор змінилась (було ${mark.games}) — перевір і збережи`].filter(Boolean).join('; ');
  return { amount, status, notes, ...(warning ? { warning } : {}) };
}

export interface Settlement { due: number; cash: number; card: number; subscription: boolean; free?: string; unpaid: number; income: number }

/** Due vs what was paid. A subscription or a free mark means nothing is owed and nothing is income. */
export function settle(due: number, mark: Mark = {}): Settlement {
  const cash = mark.cash ?? 0, card = mark.card ?? 0, subscription = !!mark.subscription;
  const waived = subscription || !!mark.free;
  return {
    due, cash, card, subscription, ...(mark.free ? { free: mark.free } : {}),
    unpaid: waived ? 0 : due - cash - card, income: waived ? 0 : due,
  };
}

/** The organizer's pay: perPlayer for each player of 2+ games, half for 1 game; organizers themselves are not counted. */
export function orgPay(rows: { games: number; status: string }[], perPlayer: number): { multi: number; single: number; amount: number } {
  const rest = rows.filter((r) => r.status !== ORGANIZER);
  const multi = rest.filter((r) => r.games >= 2).length;
  const single = rest.filter((r) => r.games === 1).length;
  return { multi, single, amount: multi * perPlayer + single * perPlayer / 2 };
}

/** Likely evening judges: hosts who hosted all games of the evening or all but one (2+ games). */
export function judgeHints(games: { host: string }[]): { host: string; hosted: number; total: number }[] {
  const total = games.length;
  if (total < 2) return [];
  const counts = new Map<string, number>();
  for (const g of games) if (g.host) counts.set(g.host, (counts.get(g.host) ?? 0) + 1);
  return [...counts].filter(([, n]) => n >= total - 1).map(([host, hosted]) => ({ host, hosted, total })).sort((a, b) => b.hosted - a.hosted);
}

/** Days of a tournament-list date: «04.07.2026», «06–14.07.2026», «30.06–02.07.2026», «30.06.2026–02.07.2026». */
export function tournamentDays(s: string): string[] {
  const iso = (d: number, m: number, y: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  let r = s.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (r) return [iso(+r[1], +r[2], +r[3])];
  let from: string, to: string;
  if ((r = s.match(/^(\d{1,2})\s*[–-]\s*(\d{1,2})\.(\d{1,2})\.(\d{4})$/))) [from, to] = [iso(+r[1], +r[3], +r[4]), iso(+r[2], +r[3], +r[4])];
  else if ((r = s.match(/^(\d{1,2})\.(\d{1,2})\s*[–-]\s*(\d{1,2})\.(\d{1,2})\.(\d{4})$/))) [from, to] = [iso(+r[1], +r[2], +r[5]), iso(+r[3], +r[4], +r[5])];
  else if ((r = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})\s*[–-]\s*(\d{1,2})\.(\d{1,2})\.(\d{4})$/))) [from, to] = [iso(+r[1], +r[2], +r[3]), iso(+r[4], +r[5], +r[6])];
  else return [];
  const out: string[] = [];
  for (let t = Date.parse(from); t <= Date.parse(to) && out.length < 62; t += 86400000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

/** Date → event type from config/club tournaments of seasons ≥ [startSeason]. */
export function eventDates(tournaments: { season?: number; type?: string; date?: string }[], startSeason: number): Map<string, EventType> {
  const out = new Map<string, EventType>();
  for (const t of tournaments) {
    if ((t.season ?? 0) < startSeason || !t.date) continue;
    const type: EventType | null = t.type === 'marathon' || t.type === 'minicap' || t.type === 'bigcap' ? t.type
      : t.type === 'tournament' && tournamentDays(t.date).length > 1 ? 'series' : t.type === 'tournament' ? 'tournament' : null;
    if (type) for (const d of tournamentDays(t.date)) out.set(d, type);
  }
  return out;
}

/** Adds the marathons and series hosts set up on /host/ (Firestore `series`); a config/club tournament on that date wins. */
export function withSeries(auto: Map<string, EventType>, series: { type?: string; date?: string }[]): Map<string, EventType> {
  const out = new Map(auto);
  for (const s of series) if ((s.type === 'marathon' || s.type === 'series') && s.date && !out.has(s.date)) out.set(s.date, s.type);
  return out;
}

export interface Row { player: string; games: number; charge: Charge; pay: Settlement; receiver: string; mark?: Mark }
export interface DayView {
  date: string; eventType: EventType | null; auto: EventType | null; override: DayDoc['eventType']; eventPrice?: number;
  organizer: string; saved: boolean; rows: Row[];
  totals: { due: number; income: number; cash: number; card: number; subscription: number; free: number; unpaid: number };
  cashByReceiver: Record<string, number>;
  org: ReturnType<typeof orgPay>;
  hints: ReturnType<typeof judgeHints>;
}
export interface Evening {
  date: string; eventType: EventType | null; games: number; due: number; cash: number; card: number;
  subscription: boolean; free?: string; unpaid: number; notes: string[];
}
export interface PlayerLedger { player: string; opening: number; unpaid: number; paid: number; debt: number; evenings: Evening[]; records: PaymentRecord[] }

/** Everyone's debt (largest first) and each evening's table (newest first). Debt = opening + unpaid − records. */
export function buildLedger(input: { games: PlayedGame[]; cfg: PaymentsConfig; days: DayDoc[]; records: PaymentRecord[]; auto: Map<string, EventType> }) {
  const { cfg } = input;
  const byDay = new Map<string, PlayedGame[]>();
  for (const g of input.games) {
    if (g.date < cfg.fromDate) continue;
    byDay.set(g.date, [...(byDay.get(g.date) ?? []), g]);
  }
  const docs = new Map(input.days.map((d) => [d.date, d]));
  const players = new Map<string, PlayerLedger>();
  const ledgerOf = (p: string) => {
    let l = players.get(p);
    if (!l) players.set(p, (l = { player: p, opening: 0, unpaid: 0, paid: 0, debt: 0, evenings: [], records: [] }));
    return l;
  };
  for (const [p, v] of Object.entries(cfg.opening)) ledgerOf(p).opening = v;
  const days: DayView[] = [];
  for (const date of [...byDay.keys()].sort().reverse()) {
    const doc = docs.get(date);
    const override = doc?.eventType ?? null;
    const auto = input.auto.get(date) ?? null;
    const eventType = override === 'none' ? null : override ?? auto;
    const organizer = doc?.organizer ?? '';
    const counts = new Map<string, number>();
    for (const g of byDay.get(date)!) for (const p of new Set(g.players)) counts.set(p, (counts.get(p) ?? 0) + 1);
    const rows: Row[] = [];
    for (const [player, games] of counts) {
      const mark = doc?.marks[player];
      const charge = chargeFor({ date, games, player, cfg, eventType, eventPrice: doc?.eventPrice, mark });
      rows.push({ player, games, charge, pay: settle(charge.amount, mark), receiver: mark?.receiver ?? organizer, mark });
    }
    rows.sort((a, b) => a.player.localeCompare(b.player, 'uk'));
    const totals = { due: 0, income: 0, cash: 0, card: 0, subscription: 0, free: 0, unpaid: 0 };
    const cashByReceiver: Record<string, number> = {};
    for (const r of rows) {
      const { pay } = r;
      totals.due += pay.due; totals.income += pay.income; totals.cash += pay.cash; totals.card += pay.card; totals.unpaid += pay.unpaid;
      if (pay.subscription) totals.subscription += pay.due;
      if (pay.free) totals.free += pay.due;
      if (pay.cash) cashByReceiver[r.receiver] = (cashByReceiver[r.receiver] ?? 0) + pay.cash;
      const l = ledgerOf(r.player);
      l.evenings.push({
        date, eventType, games: r.games, due: pay.due, cash: pay.cash, card: pay.card, subscription: pay.subscription,
        ...(pay.free ? { free: pay.free } : {}), unpaid: pay.unpaid, notes: r.charge.notes,
      });
      l.unpaid += pay.unpaid;
    }
    days.push({
      date, eventType, auto, override, ...(doc?.eventPrice !== undefined ? { eventPrice: doc.eventPrice } : {}), organizer, saved: !!doc, rows, totals, cashByReceiver,
      org: orgPay(rows.map((r) => ({ games: r.games, status: r.charge.status })), cfg.orgPerPlayer),
      hints: judgeHints(byDay.get(date)!),
    });
  }
  for (const r of input.records) {
    const l = ledgerOf(r.player);
    l.records.push(r);
    l.paid += r.amount;
  }
  for (const l of players.values()) {
    l.debt = l.opening + l.unpaid - l.paid;
    l.records.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  }
  return {
    players: [...players.values()].sort((a, b) => b.debt - a.debt || a.player.localeCompare(b.player, 'uk')),
    days,
  };
}

/** What a player sees on their profile: debt and the evenings behind it. Stored in Firestore, one doc per player. */
export interface DebtSnapshot { player: string; debt: number; opening: number; evenings: Evening[]; records: { date: string; amount: number; note: string; method?: PayMethod }[] }

export function toSnapshot(l: PlayerLedger): DebtSnapshot {
  return {
    player: l.player, debt: l.debt, opening: l.opening,
    evenings: [...l.evenings].sort((a, b) => b.date.localeCompare(a.date)),
    // by date then id: the snapshot must not depend on the order Firestore returned the records in
    records: [...l.records].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
      .map((r) => ({ date: r.date, amount: r.amount, note: r.note, ...(r.method ? { method: r.method } : {}) })),
  };
}

/** A stored playerDebts doc back into the shape toSnapshot produces: stamp fields dropped, optional fields absent (never null). */
export function snapshotFromDoc(d: Record<string, unknown>): DebtSnapshot {
  const num = (v: unknown) => (typeof v === 'number' ? v : 0);
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []);
  return {
    player: str(d.player), debt: num(d.debt), opening: num(d.opening),
    evenings: list(d.evenings).map((e) => ({
      date: str(e.date), eventType: isEventType(e.eventType) ? e.eventType : null, games: num(e.games), due: num(e.due),
      cash: num(e.cash), card: num(e.card), subscription: e.subscription === true,
      ...(typeof e.free === 'string' && e.free ? { free: e.free } : {}),
      unpaid: num(e.unpaid), notes: Array.isArray(e.notes) ? e.notes.filter((n): n is string => typeof n === 'string') : [],
    })),
    records: list(d.records).map((r) => ({ date: str(r.date), amount: num(r.amount), note: str(r.note), ...(isPayMethod(r.method) ? { method: r.method } : {}) })),
  };
}

/**
 * A day's document from the edited table. Every row's status, due and game count are written from its charge, so the price stays frozen.
 * [view] must be built with the edits applied, so the frozen values come from the edited marks. Undefined fields are dropped
 * (Firestore rejects them).
 */
export function dayToDoc(view: DayView, edits: Record<string, Mark>, head: { eventType: DayDoc['eventType']; eventPrice?: number; organizer: string }): DayDoc {
  const marks: Record<string, Mark> = {};
  for (const r of view.rows) {
    const mark = edits[r.player] ?? r.mark ?? {};
    const defined = Object.fromEntries(Object.entries(mark).filter(([, v]) => v !== undefined)) as Mark;
    marks[r.player] = { ...defined, status: r.charge.status, due: r.charge.amount, games: r.games };
  }
  return {
    date: view.date, eventType: head.eventType,
    ...(head.eventPrice !== undefined ? { eventPrice: head.eventPrice } : {}),
    ...(head.organizer ? { organizer: head.organizer } : {}),
    marks,
  };
}

/**
 * An edited row's mark with what stays frozen from the stored one. [next] is the mark read from the table; it has a
 * status only when one was picked by hand (that status wins, unfrozen). Otherwise the stored status is kept (dropped on
 * [recompute]) and the stored due is kept only if nothing that prices the row changed: the evening's type/price
 * ([headChanged]), «×2» or the custom amount; the stored game count goes with it.
 */
export function carryFrozen(prev: Mark | undefined, next: Mark, o: { headChanged: boolean; recompute: boolean }): Mark {
  const out: Mark = { ...next };
  delete out.due;
  delete out.games;
  if (next.status !== undefined || !prev || o.recompute) return out;
  if (prev.status !== undefined) out.status = prev.status;
  if (prev.due !== undefined && !o.headChanged && !!prev.russian === !!next.russian && prev.amount === next.amount) {
    out.due = prev.due;
    if (prev.games !== undefined) out.games = prev.games;
  }
  return out;
}

/** Who took a row's money: stored explicitly whenever the row has cash or card, so a later organizer change does not move it. */
export function markReceiver(picked: string, organizer: string, money: { cash?: number; card?: number }): string | undefined {
  if (!((money.cash ?? 0) > 0 || (money.card ?? 0) > 0)) return undefined;
  return picked || organizer || undefined;
}

/** Player snapshots go out only after cutover: until fromDate is set the ledger is not the club's yet. */
export const snapshotsEnabled = (cfg: PaymentsConfig): boolean => cfg.fromDate !== '';

/** JSON with sorted object keys, so equal snapshots compare equal as strings. */
export function stableJson(v: unknown): string {
  const sort = (x: unknown): unknown => Array.isArray(x) ? x.map(sort)
    : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, y]) => [k, sort(y)])) : x;
  return JSON.stringify(sort(v));
}

/** The display name inside a stored snapshot (the doc key is lower-cased). */
function storedName(json: string): string | undefined {
  try { const p = (JSON.parse(json) as { player?: unknown }).player; return typeof p === 'string' ? p : undefined; } catch { return undefined; }
}

/** Snapshot docs to write: changed ones, plus an empty one for stored players that left the ledger. [existing]: key → stableJson of the stored doc. */
export function snapshotWrites(ledger: PlayerLedger[], existing: Map<string, string>): Map<string, DebtSnapshot> {
  const out = new Map<string, DebtSnapshot>();
  const seen = new Set<string>();
  for (const l of ledger) {
    const key = playerKey(l.player);
    seen.add(key);
    const snap = toSnapshot(l);
    if (existing.get(key) !== stableJson(snap)) out.set(key, snap);
  }
  for (const [key, json] of existing) {
    if (seen.has(key)) continue;
    const empty: DebtSnapshot = { player: storedName(json) ?? decodeURIComponent(key), debt: 0, opening: 0, evenings: [], records: [] };
    if (json !== stableJson(empty)) out.set(key, empty);
  }
  return out;
}

/** Today's date (YYYY-MM-DD) in Kyiv. */
export function kyivToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Evenings of past days only: an evening is hidden from the player until it is over. */
export function visibleEvenings(s: DebtSnapshot, today: string): Evening[] {
  return s.evenings.filter((e) => e.date < today);
}

/** Pasted «name<TAB or 2+ spaces>amount» lines → opening balances by roster name; unmatched names listed apart. */
export function parseOpening(text: string, resolve: (raw: string) => string, roster: Set<string>): { balances: Record<string, number>; unknown: string[]; invalid: string[] } {
  const balances: Record<string, number> = {};
  const unknown: string[] = [];
  const invalid: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const m = line.trim().match(/^(.+?)(?:\t+|\s{2,})\s*(\S.*)$/);
    const amount = m ? Number(m[2].replace(/[\s\u00a0]/g, '').replace(',', '.')) : NaN;
    if (!m || !Number.isFinite(amount)) { invalid.push(line.trim()); continue; }
    if (amount === 0) continue;
    const name = resolve(m[1].trim());
    if (roster.has(name)) balances[name] = (balances[name] ?? 0) + amount;
    else if (!unknown.includes(name)) unknown.push(name);
  }
  return { balances, unknown, invalid };
}

/** Game seat names → roster display names (names and nicknames, case-insensitive); unknown names stay as written. */
export function nameResolver(roster: { name: string; nicknames?: string[] }[]) {
  const m = new Map<string, string>();
  for (const p of roster) for (const n of [p.name, ...(p.nicknames ?? [])]) if (!m.has(n.trim().toLowerCase())) m.set(n.trim().toLowerCase(), p.name);
  return (raw: string) => m.get(raw.trim().toLowerCase()) ?? raw.trim();
}

/** Reads payments/config, filling anything missing from DEFAULT_CONFIG. A doc without `statuses` is the legacy shape (students / organizers lists). */
export function toConfig(d: Record<string, unknown> | undefined): PaymentsConfig {
  const p = (d?.prices ?? {}) as Partial<Prices> & { student?: unknown };
  const num = (v: unknown, dflt: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : dflt);
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const rec = <T>(v: unknown, ok: (x: unknown) => x is T) => Object.fromEntries(Object.entries((v ?? {}) as Record<string, unknown>).filter((e): e is [string, T] => ok(e[1])));
  const isStr = (x: unknown): x is string => typeof x === 'string';
  const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
  const D = DEFAULT_CONFIG.prices;
  const events: Prices['events'] = {};
  for (const [k, v] of Object.entries(p.events ?? {})) if (isEventType(k) && typeof v === 'number' && v >= 0) events[k] = v;
  const legacy = !d || !('statuses' in d);
  const statusPrices: Record<string, number> = { ...D.statuses };
  if (legacy) statusPrices['С/Ш'] = num(p.student, D.statuses['С/Ш']);
  else for (const [k, v] of Object.entries(p.statuses ?? {})) if (typeof v === 'number' && v >= 0) statusPrices[k] = v;
  const organizers = strs(d?.organizers);
  const statuses: Record<string, string> = legacy
    ? { ...Object.fromEntries(strs(d?.students).map((n) => [n, 'С/Ш'])), ...Object.fromEntries(organizers.map((n) => [n, ORGANIZER])) }
    : rec(d?.statuses, isStr);
  return {
    prices: {
      weekday: Object.fromEntries(Object.entries(D.weekday).map(([k, v]) => [k, num(p.weekday?.[k], v)])),
      statuses: statusPrices, single: num(p.single, D.single), events,
    },
    orgPerPlayer: num(d?.orgPerPlayer, DEFAULT_CONFIG.orgPerPlayer),
    statuses, organizers,
    opening: legacy ? {} : rec(d?.opening, isNum),
    fromDate: legacy || typeof d?.fromDate !== 'string' ? '' : d.fromDate,
    telegram: rec(d?.telegram, isStr),
  };
}
