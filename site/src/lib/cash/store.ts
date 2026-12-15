// Firebase client for /payments/cash/. Rules (firestore.rules): payments/cash and cashEntries are finance-only.
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import type { ClubAdmin } from '../club/store';
import { loadPayments, type PaymentsData } from '../payments/store';
import { cashConfigFromDoc, entryFromDoc, type CashConfig, type CashEntry, type EntryInput } from './cash';
import { subFromDoc, type Subscription } from '../subs/subs';

export interface CashData { payments: PaymentsData; config: CashConfig; entries: CashEntry[]; subs: Subscription[] }
export type { EntryInput };

const stamp = (u: ClubAdmin) => ({ updatedAt: serverTimestamp(), updatedBy: u.uid, updatedByEmail: u.email });
const fields = (e: EntryInput) =>
  ({ date: e.date, kind: e.kind, amount: e.amount, method: e.method, category: e.category, note: e.note });

export async function loadCash(): Promise<CashData> {
  const [payments, cfg, entries, subs] = await Promise.all([
    loadPayments(),
    getDoc(doc(db, 'payments', 'cash')),
    getDocs(collection(db, 'cashEntries')),
    getDocs(collection(db, 'subscriptions')),
  ]);
  return {
    payments,
    config: cashConfigFromDoc(cfg.exists() ? cfg.data() : undefined),
    entries: entries.docs.map((d) => entryFromDoc(d.id, d.data())).filter((e): e is CashEntry => e !== null),
    subs: subs.docs.map((d) => subFromDoc(d.id, d.data())).filter((s): s is Subscription => s !== null),
  };
}

export const saveCashConfig = (c: CashConfig, u: ClubAdmin) =>
  setDoc(doc(db, 'payments', 'cash'), {
    opening: { cash: c.opening.cash, card: c.opening.card },
    accounts: c.accounts.map((a) => ({ name: a.name, amount: a.amount, inCard: a.inCard })),
    ...stamp(u),
  });

export const addEntry = (e: EntryInput, u: ClubAdmin) =>
  addDoc(collection(db, 'cashEntries'), {
    ...fields(e), createdAt: serverTimestamp(), createdBy: u.uid, createdByEmail: u.email, ...stamp(u),
  });

/** updateDoc keeps the created* fields as they are. */
export const updateEntry = (id: string, e: EntryInput, u: ClubAdmin) =>
  updateDoc(doc(db, 'cashEntries', id), { ...fields(e), ...stamp(u) });

export const deleteEntry = (id: string) => deleteDoc(doc(db, 'cashEntries', id));
