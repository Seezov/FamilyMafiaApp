// Debts for club evenings (/payments/). Pure: the page and a future Telegram bot share it.
// A player is charged once per game day they sat in at least one game; the price rules are the
// club's (see chargeFor). Debt = charged − paid, from config.startSeason on.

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

/** Per-evening facts about one player. due/status freeze the price when the evening was closed. */
export interface Mark {
  cash?: number; card?: number; subscription?: boolean;
  /** Non-empty reason: the player owes nothing and brings no income. */
  free?: string;
  receiver?: string; russian?: boolean; amount?: number; status?: string; due?: number;
}
/** eventType: null = take it from the tournament list, 'none' = an ordinary evening. */
export interface DayDoc { date: string; eventType: EventType | 'none' | null; eventPrice?: number; organizer?: string; marks: Record<string, Mark> }
export interface PaymentRecord { id: string; player: string; amount: number; date: string; note: string; byEmail: string }
export interface PlayedGame { season: number; date: string; players: string[] }

export interface Charge { amount: number; status: string; notes: string[]; warning?: string }

/** ISO weekday of a YYYY-MM-DD date: 1 = Monday … 7 = Sunday. */
export function weekday(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7;
}

/**
 * One player's due for one evening, first rule wins: a set amount; a frozen due; a special evening
 * with a price (no discounts); one game = the single price; the status price («Повна» = weekday).
 * Playing in Russian doubles it, except a set amount or a frozen due.
 */
export function chargeFor(o: { date: string; games: number; player: string; cfg: PaymentsConfig; eventType: EventType | null; eventPrice?: number; mark?: Mark }): Charge {
  const { cfg, mark = {} } = o;
  const status = mark.status ?? cfg.statuses[o.player] ?? FULL;
  if (mark.amount !== undefined) return { amount: mark.amount, status, notes: ['сума вручну'] };
  if (mark.due !== undefined) return { amount: mark.due, status, notes: ['зафіксовано'] };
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
    if (o.games === 1) { amount = cfg.prices.single; notes.push('1 гра'); }
    else {
      amount = status === FULL ? weekdayPrice : cfg.prices.statuses[status] ?? weekdayPrice;
      if (status !== FULL) notes.push(status);
    }
  }
  if (mark.russian) { amount *= 2; notes.push('російською ×2'); }
  return { amount, status, notes, ...(warning ? { warning } : {}) };
}

export interface Settlement { due: number; cash: number; card: number; subscription: boolean; free?: string; unpaid: number; income: number }

/** Due vs what was paid. A subscription or a free mark means nothing is owed and nothing is income. */
export function settle(due: number, mark: Mark = {}): Settlement {
  const cash = mark.cash ?? 0, card = mark.card ?? 0, subscription = !!mark.subscription;
  const waived = subscription || mark.free !== undefined;
  return {
    due, cash, card, subscription, ...(mark.free !== undefined ? { free: mark.free } : {}),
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

export interface Evening { date: string; games: number; eventType: EventType | null; charge: Charge; mark?: Mark }
export interface PlayerLedger { player: string; charged: number; paid: number; debt: number; evenings: Evening[]; records: PaymentRecord[] }
export interface DayView { date: string; eventType: EventType | null; auto: EventType | null; override: DayDoc['eventType']; total: number;
  players: { player: string; games: number; charge: Charge; mark?: Mark }[] }

/** Everyone's charges, payments and debt (largest first) and each evening's breakdown (newest first). */
export function buildLedger(input: { games: PlayedGame[]; cfg: PaymentsConfig; days: DayDoc[]; records: PaymentRecord[]; auto: Map<string, EventType> }) {
  const { cfg } = input;
  const byDay = new Map<string, Map<string, number>>();
  for (const g of input.games) {
    if (g.date < cfg.fromDate) continue;
    const m = byDay.get(g.date) ?? new Map<string, number>();
    for (const p of new Set(g.players)) m.set(p, (m.get(p) ?? 0) + 1);
    byDay.set(g.date, m);
  }
  const docs = new Map(input.days.map((d) => [d.date, d]));
  const players = new Map<string, PlayerLedger>();
  const ledgerOf = (p: string) => {
    let l = players.get(p);
    if (!l) players.set(p, (l = { player: p, charged: 0, paid: 0, debt: 0, evenings: [], records: [] }));
    return l;
  };
  const days: DayView[] = [];
  for (const date of [...byDay.keys()].sort().reverse()) {
    const override = docs.get(date)?.eventType ?? null;
    const auto = input.auto.get(date) ?? null;
    const eventType = override === 'none' ? null : override ?? auto;
    const view: DayView = { date, eventType, auto, override, total: 0, players: [] };
    for (const [player, games] of byDay.get(date)!) {
      const mark = docs.get(date)?.marks[player];
      const charge = chargeFor({ date, games, player, cfg, eventType, mark });
      view.players.push({ player, games, charge, mark });
      view.total += charge.amount;
      const l = ledgerOf(player);
      l.evenings.push({ date, games, eventType, charge, mark });
      l.charged += charge.amount;
    }
    view.players.sort((a, b) => a.player.localeCompare(b.player, 'uk'));
    days.push(view);
  }
  for (const r of input.records) {
    const l = ledgerOf(r.player);
    l.records.push(r);
    l.paid += r.amount;
  }
  for (const l of players.values()) {
    l.debt = l.charged - l.paid;
    l.records.sort((a, b) => b.date.localeCompare(a.date));
  }
  return {
    players: [...players.values()].sort((a, b) => b.debt - a.debt || a.player.localeCompare(b.player, 'uk')),
    days,
  };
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
