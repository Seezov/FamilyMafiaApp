// Firebase client for /payments/subs/. Rules (firestore.rules): subscriptions and freeGrants are finance-only.
import { addDoc, collection, deleteDoc, doc, getDocs, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import type { ClubAdmin } from '../club/store';
import { grantFromDoc, subFromDoc, type FreeGrant, type Subscription } from './subs';

export interface SubsData { subs: Subscription[]; grants: FreeGrant[] }

const stamp = (u: ClubAdmin) => ({ updatedAt: serverTimestamp(), updatedBy: u.uid, updatedByEmail: u.email });
const created = (u: ClubAdmin) => ({ createdAt: serverTimestamp(), createdBy: u.uid, createdByEmail: u.email });

export async function loadSubs(): Promise<SubsData> {
  const [subs, grants] = await Promise.all([getDocs(collection(db, 'subscriptions')), getDocs(collection(db, 'freeGrants'))]);
  return {
    subs: subs.docs.map((d) => subFromDoc(d.id, d.data())).filter((s): s is Subscription => s !== null),
    grants: grants.docs.map((d) => grantFromDoc(d.id, d.data())).filter((g): g is FreeGrant => g !== null),
  };
}

/** id null = a new document; updateDoc keeps the created* fields. */
function save<T extends object>(coll: string, id: string | null, fields: T, u: ClubAdmin) {
  return id ? updateDoc(doc(db, coll, id), { ...fields, ...stamp(u) })
    : addDoc(collection(db, coll), { ...fields, ...created(u), ...stamp(u) });
}

export const saveSub = (id: string | null, s: Omit<Subscription, 'id'>, u: ClubAdmin) => save('subscriptions', id, s, u);
export const deleteSub = (id: string) => deleteDoc(doc(db, 'subscriptions', id));
export const saveGrant = (id: string | null, g: Omit<FreeGrant, 'id'>, u: ClubAdmin) => save('freeGrants', id, g, u);
export const deleteGrant = (id: string) => deleteDoc(doc(db, 'freeGrants', id));
