// Firebase client for the /host/ page. Thin on purpose: all game logic lives in
// form.ts / validate.ts (unit-tested); access control lives in firestore.rules.
import { onAuthStateChanged } from 'firebase/auth';
import { rememberAccount, rememberAdmin, rememberFinance, rememberHost } from '../admin-flag';
import { rememberBadge } from '../account/store';
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, query, runTransaction, serverTimestamp, updateDoc, where, type Timestamp,
} from 'firebase/firestore';
import { auth, db, popupClosed, signIn, signOutUser } from '../firebase';
import type { DocBody } from './form';
import type { GameDoc } from './types';
import type { SeriesType, Sub } from './seating';

export { signIn, signOutUser };

export type HostUser = { uid: string; email: string; name: string; admin: boolean };
export class StaleGameError extends Error {}

export function onUser(cb: (u: HostUser | null | 'not-host') => void) {
  onAuthStateChanged(auth, async (u) => {
    if (!u?.email) { rememberAdmin(false); rememberFinance(false); rememberHost(null); rememberAccount(null); return cb(null); }
    void rememberBadge(u.uid, u.displayName ?? u.email);
    const host = await getDoc(doc(db, 'hosts', u.email)).catch(() => null);
    if (!host?.exists()) { rememberAdmin(false); rememberFinance(false); rememberHost(null); return cb('not-host'); }
    rememberAdmin(host.data().admin === true);
    rememberFinance(host.data().finance === true);
    rememberHost(String(host.data().name ?? u.email));
    cb({ uid: u.uid, email: u.email, name: String(host.data().name ?? u.email), admin: host.data().admin === true });
  });
}

export async function listSeasonGames(season: number) {
  const snap = await getDocs(query(collection(db, 'games'), where('season', '==', season)));
  return snap.docs.map((d) => ({ ...(d.data() as GameDoc), id: d.id }));
}

export const millis = (t: unknown) => (t as Timestamp | null)?.toMillis?.() ?? 0;

export async function saveGame(
  body: DocBody,
  existing: { id: string; updatedAtMillis: number } | null,
  user: HostUser,
): Promise<string> {
  const ref = existing ? doc(db, 'games', existing.id) : doc(collection(db, 'games'));
  await runTransaction(db, async (tx) => {
    const stamp = { updatedBy: user.uid, updatedAt: serverTimestamp() };
    if (existing) {
      const cur = await tx.get(ref);
      if (!cur.exists() || millis(cur.data().updatedAt) !== existing.updatedAtMillis) throw new StaleGameError();
      const { createdBy, createdAt } = cur.data();
      tx.set(ref, { ...body, createdBy, createdAt, ...stamp });
    } else {
      tx.set(ref, { ...body, createdBy: user.uid, createdAt: serverTimestamp(), ...stamp });
    }
    tx.set(doc(db, 'meta', 'state'), { updatedAt: serverTimestamp() });
  });
  return ref.id;
}

/** Why saving a game was refused: the rules only say «permission-denied», so name the likely cause. */
export function explainSaveError(e: unknown, user: HostUser, editing: { createdBy?: string; host?: string } | null): string {
  if ((e as { code?: string }).code !== 'permission-denied') return explainError(e);
  console.error('Game save refused by Firestore', e, { as: user.email, admin: user.admin, editing });
  const now = auth.currentUser?.email;
  if (!now) return 'Сесія входу закінчилась — увійди ще раз і збережи.';
  if (now !== user.email) return `Зараз увійдено як ${now}, а форма відкрита для ${user.email}. Перезавантаж сторінку.`;
  if (editing && editing.createdBy !== user.uid && !user.admin) {
    return editing.host === user.name
      ? `Цю гру вніс інший акаунт. Ти можеш її змінити як ведучий, але поле «Ведучий» має лишитись «${user.name}».`
      : `Змінити цю гру може акаунт, який її вніс, ведучий гри (${editing.host ?? '—'}) або адмін.`;
  }
  return `База не прийняла гру (акаунт ${now}). Чернетка збережена; надішли скрін адміну.`;
}

// ── Marathons / series (Firestore `series`): 10 players and their seats per game ──
export interface Series { id: string; type: SeriesType; date: string; players: string[]; rounds: { seats: string[] }[]; subs?: Sub[]; createdBy: string }

/** Newest first. Hosts read them; firestore.rules checks the shape. */
export async function listSeries(): Promise<Series[]> {
  const snap = await getDocs(collection(db, 'series'));
  return snap.docs.map((d) => ({ ...(d.data() as Omit<Series, 'id'>), id: d.id }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

export async function saveSeries(s: Omit<Series, 'id' | 'createdBy'>, user: HostUser): Promise<string> {
  const ref = await addDoc(collection(db, 'series'), { ...s, createdBy: user.uid, createdAt: serverTimestamp() });
  return ref.id;
}

export const deleteSeries = (id: string) => deleteDoc(doc(db, 'series', id));

export const updateSeries = (id: string, s: Pick<Series, 'players' | 'rounds' | 'subs'>) =>
  updateDoc(doc(db, 'series', id), { players: s.players, rounds: s.rounds, subs: s.subs ?? [] });

export function explainError(e: unknown): string {
  if (e instanceof StaleGameError) return 'Гру змінили з іншого пристрою — перезавантаж сторінку.';
  const code = (e as { code?: string }).code ?? '';
  if (code === 'permission-denied') return 'Немає прав на цю дію.';
  if (code === 'unavailable' || code === 'deadline-exceeded' || !navigator.onLine) return 'Немає зʼєднання. Чернетка збережена — спробуй ще.';
  if (code === 'auth/popup-closed-by-user') return popupClosed();
  return `Помилка: ${code || (e as Error).message}`;
}
