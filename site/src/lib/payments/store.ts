// Firebase client for /payments/. Access control lives in firestore.rules: payments/config,
// paymentDays, paymentRecords are finance-only (hosts/{email}.finance == true); playerDebts are written
// by finance and read by finance or by the approved player they belong to; games, config/players and
// config/club are public reads.
import {
  addDoc, collection, deleteDoc, deleteField, doc, FieldPath, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import type { ClubAdmin } from '../club/store';
import {
  eventDates, withSeries, isEventType, isPayMethod, nameResolver, snapshotFromDoc, stableJson, toConfig,
  type DayDoc, type DebtSnapshot, type EventType, type Mark, type PaymentRecord, type PaymentsConfig, type PayMethod, type PlayedGame,
} from './payments';

export { dayToDoc } from './payments';

/** First club season the ledger covers. */
const START_SEASON = 32;

const stamp = (u: ClubAdmin) => ({ updatedAt: serverTimestamp(), updatedBy: u.uid, updatedByEmail: u.email });

export interface PaymentsData {
  cfg: PaymentsConfig; games: PlayedGame[]; days: DayDoc[]; records: PaymentRecord[];
  auto: Map<string, EventType>; roster: string[];
  /** Raw seat/host name → roster name. */
  resolve: (raw: string) => string;
  /** playerDebts doc id → stableJson of the stored snapshot (stamp fields stripped). */
  existing: Map<string, string>;
}

const nonNeg = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** A stored mark; the old shape's `newbie: true` and `free: ''` become a free reason. */
function toMark(v: unknown): Mark | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const m: Mark = {};
  if (nonNeg(o.cash)) m.cash = o.cash;
  if (nonNeg(o.card)) m.card = o.card;
  if (o.subscription === true) m.subscription = true;
  if (o.russian === true) m.russian = true;
  if (typeof o.free === 'string' && o.free) m.free = o.free;
  else if (o.newbie === true) m.free = 'привів новачка';
  else if (o.free === '') m.free = 'безкоштовно';
  if (typeof o.receiver === 'string' && o.receiver) m.receiver = o.receiver;
  if (typeof o.status === 'string' && o.status) m.status = o.status;
  if (nonNeg(o.amount)) m.amount = o.amount;
  if (nonNeg(o.due)) m.due = o.due;
  if (nonNeg(o.games)) m.games = o.games;
  return Object.keys(m).length ? m : null;
}

export async function loadPayments(): Promise<PaymentsData> {
  const cfgSnap = await getDoc(doc(db, 'payments', 'config'));
  const cfg = toConfig(cfgSnap.exists() ? cfgSnap.data() : undefined);
  const [games, days, records, debts, players, club, series] = await Promise.all([
    getDocs(query(collection(db, 'games'), where('season', '>=', START_SEASON))),
    getDocs(collection(db, 'paymentDays')),
    getDocs(collection(db, 'paymentRecords')),
    getDocs(collection(db, 'playerDebts')),
    getDoc(doc(db, 'config', 'players')),
    getDoc(doc(db, 'config', 'club')),
    getDocs(collection(db, 'series')),
  ]);
  const rosterList = (players.exists() ? players.data().players : []) as { name: string; nicknames?: string[] }[];
  const resolve = nameResolver(rosterList);
  return {
    cfg,
    games: games.docs.map((d) => {
      const g = d.data();
      return {
        season: g.season, date: g.date, host: resolve(String(g.host ?? '')),
        players: (g.seats as { player: string }[]).map((s) => resolve(s.player)),
      };
    }),
    days: days.docs.map((d) => {
      const x = d.data();
      const marks: Record<string, Mark> = {};
      for (const [p, v] of Object.entries((x.marks ?? {}) as Record<string, unknown>)) {
        const m = toMark(v);
        if (m) marks[p] = m;
      }
      return {
        date: d.id, eventType: x.eventType === 'none' || isEventType(x.eventType) ? x.eventType : null,
        ...(nonNeg(x.eventPrice) ? { eventPrice: x.eventPrice } : {}),
        ...(typeof x.organizer === 'string' && x.organizer ? { organizer: x.organizer } : {}),
        marks,
      };
    }),
    records: records.docs.map((d) => {
      const x = d.data();
      return { id: d.id, player: String(x.player), amount: Number(x.amount), date: String(x.date), note: String(x.note ?? ''), byEmail: String(x.createdByEmail ?? ''),
        ...(isPayMethod(x.method) ? { method: x.method } : {}) };
    }),
    auto: withSeries(eventDates(club.exists() ? club.data().tournaments ?? [] : [], START_SEASON), series.docs.map((d) => d.data())),
    roster: rosterList.map((p) => p.name),
    resolve,
    existing: new Map(debts.docs.map((d) => [d.id, stableJson(snapshotFromDoc(d.data()))])),
  };
}

export const saveConfig = (cfg: PaymentsConfig, u: ClubAdmin) =>
  setDoc(doc(db, 'payments', 'config'), {
    prices: cfg.prices, orgPerPlayer: cfg.orgPerPlayer, statuses: cfg.statuses, organizers: cfg.organizers,
    opening: cfg.opening, fromDate: cfg.fromDate, telegram: cfg.telegram, ...stamp(u),
  });

export const saveDay = (d: DayDoc, u: ClubAdmin) =>
  setDoc(doc(db, 'paymentDays', d.date), {
    eventType: d.eventType, marks: d.marks,
    ...(d.eventPrice !== undefined ? { eventPrice: d.eventPrice } : {}),
    ...(d.organizer ? { organizer: d.organizer } : {}),
    ...stamp(u),
  });

export const addRecord = (r: Omit<PaymentRecord, 'id' | 'byEmail'> & { method: PayMethod }, u: ClubAdmin) =>
  addDoc(collection(db, 'paymentRecords'), { ...r, createdAt: serverTimestamp(), createdBy: u.uid, createdByEmail: u.email });

export const deleteRecord = (id: string) => deleteDoc(doc(db, 'paymentRecords', id));

/** Sets how an old repayment was paid (the only change the rules allow on a record). */
export const setRecordMethod = (id: string, method: PayMethod, u: ClubAdmin) =>
  updateDoc(doc(db, 'paymentRecords', id), { method, ...stamp(u) });

/** Sets one player's opening balance (the same field the settings textarea writes); 0 removes it. */
export const setOpening = (player: string, amount: number, u: ClubAdmin) =>
  updateDoc(doc(db, 'payments', 'config'), new FieldPath('opening', player), amount === 0 ? deleteField() : amount,
    'updatedAt', serverTimestamp(), 'updatedBy', u.uid, 'updatedByEmail', u.email);

/** Writes the changed playerDebts snapshots (doc id = playerKey), 400 per batch. Returns how many were written. */
export async function writeSnapshots(writes: Map<string, DebtSnapshot>, u: ClubAdmin): Promise<number> {
  const entries = [...writes];
  for (let i = 0; i < entries.length; i += 400) {
    const batch = writeBatch(db);
    for (const [key, snap] of entries.slice(i, i + 400)) batch.set(doc(db, 'playerDebts', key), { ...snap, ...stamp(u) });
    await batch.commit();
  }
  return entries.length;
}

export function explainError(e: unknown): string {
  const code = (e as { code?: string }).code ?? '';
  if (code === 'permission-denied') return 'Немає доступу: сторінка лише для фінансистів (позначка finance у hosts) — або правила Firestore ще не опубліковані.';
  if (code === 'unavailable' || !navigator.onLine) return 'Немає зʼєднання — спробуй ще.';
  return `Помилка: ${code || (e as Error).message}`;
}
