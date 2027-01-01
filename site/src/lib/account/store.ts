// Firestore calls for /account/ and /account/admin/. Shapes must match firestore.rules.
import { onAuthStateChanged } from 'firebase/auth';
import { rememberAccount, rememberAdmin, rememberFinance, rememberHost } from '../admin-flag';
import {
  collection, deleteDoc, deleteField, doc, getDoc, getDocs, serverTimestamp, setDoc, writeBatch, type Timestamp,
} from 'firebase/firestore';
import { auth, db, popupClosed } from '../firebase';
import { playerKey } from '../profiles/core';
import type { Claim, Profile } from './state';
import { inviteKey, type Invite } from './invites';

export type AccountUser = { uid: string; email: string; name: string; admin: boolean };

export function onAccount(cb: (u: AccountUser | null) => void) {
  onAuthStateChanged(auth, async (u) => {
    if (!u?.email) { rememberAdmin(false); rememberFinance(false); rememberHost(null); rememberAccount(null); return cb(null); }
    const host = await getDoc(doc(db, 'hosts', u.email)).catch(() => null);
    rememberAdmin(host?.exists() === true && host.data().admin === true);
    rememberFinance(host?.exists() === true && host.data().finance === true);
    rememberHost(host?.exists() ? String(host.data().name ?? u.email) : null);
    cb({ uid: u.uid, email: u.email, name: u.displayName ?? u.email, admin: host?.exists() === true && host.data().admin === true });
  });
}

const toClaim = (id: string, d: Record<string, unknown>): Claim => ({
  uid: id, player: String(d.player), playerKey: String(d.playerKey), email: String(d.email),
  googleName: String(d.googleName ?? ''), status: d.status as Claim['status'],
  createdAt: (d.createdAt as Timestamp | undefined)?.toMillis?.(),
});
const toProfile = (id: string, d: Record<string, unknown>): Profile => ({
  key: id, player: String(d.player), uid: String(d.uid),
  ...(typeof d.nick === 'string' ? { nick: d.nick } : {}),
  ...(typeof d.avatar === 'string' ? { avatar: d.avatar } : {}),
});
const bump = (b: ReturnType<typeof writeBatch>) => b.set(doc(db, 'meta', 'state'), { updatedAt: serverTimestamp() });

/** Header badge for a signed-in user on pages other than /account/: their linked player's nick and avatar, else the Google name. */
export async function rememberBadge(uid: string, fallback: string) {
  const claim = await getClaim(uid).catch(() => null);
  const p = claim?.status === 'approved' ? await getDoc(doc(db, 'profiles', claim.playerKey)).catch(() => null) : null;
  const d = p?.exists() && p.data().uid === uid ? p.data() : null;
  rememberAccount({ label: String(d?.nick ?? d?.player ?? fallback), avatar: typeof d?.avatar === 'string' ? d.avatar : undefined });
}

export async function getClaim(uid: string) {
  const s = await getDoc(doc(db, 'claims', uid));
  return s.exists() ? toClaim(s.id, s.data()) : null;
}

export async function listProfiles() {
  const s = await getDocs(collection(db, 'profiles'));
  return s.docs.map((d) => toProfile(d.id, d.data()));
}

export const submitClaim = (u: AccountUser, player: string) =>
  setDoc(doc(db, 'claims', u.uid), {
    player, playerKey: playerKey(player), email: u.email, googleName: u.name.slice(0, 100),
    status: 'pending', createdAt: serverTimestamp(),
  });

export const cancelClaim = (uid: string) => deleteDoc(doc(db, 'claims', uid));

export async function saveProfile(key: string, patch: { nick: string; avatar: string | null }) {
  const b = writeBatch(db);
  b.update(doc(db, 'profiles', key), {
    nick: patch.nick ? patch.nick : deleteField(),
    avatar: patch.avatar ?? deleteField(),
    updatedAt: serverTimestamp(),
  });
  bump(b);
  await b.commit();
}

export async function listClaims() {
  const s = await getDocs(collection(db, 'claims'));
  return s.docs.map((d) => toClaim(d.id, d.data()));
}

export async function decideClaim(c: Claim, approve: boolean, adminEmail: string) {
  const b = writeBatch(db);
  b.update(doc(db, 'claims', c.uid), { status: approve ? 'approved' : 'rejected', decidedBy: adminEmail, decidedAt: serverTimestamp() });
  if (approve) {
    b.set(doc(db, 'profiles', c.playerKey), { player: c.player, uid: c.uid, updatedAt: serverTimestamp() });
    bump(b);
  }
  await b.commit();
}

export async function resetProfile(key: string, what: 'nick' | 'avatar') {
  const b = writeBatch(db);
  b.update(doc(db, 'profiles', key), { [what]: deleteField(), updatedAt: serverTimestamp() });
  bump(b);
  await b.commit();
}

export async function unlink(p: Profile) {
  const b = writeBatch(db);
  b.delete(doc(db, 'profiles', p.key));
  b.delete(doc(db, 'claims', p.uid));
  bump(b);
  await b.commit();
}

// ── Invites ──────────────────────────────────────────────────────────────
const toInvite = (id: string, d: Record<string, unknown>): Invite => ({
  email: id, player: String(d.player), createdBy: String(d.createdBy ?? ''),
  createdAt: (d.createdAt as Timestamp | undefined)?.toMillis?.(),
});

export async function listInvites() {
  const s = await getDocs(collection(db, 'invites'));
  return s.docs.map((d) => toInvite(d.id, d.data()));
}

export async function saveInvites(list: Invite[], adminEmail: string) {
  const b = writeBatch(db);
  for (const i of list) {
    b.set(doc(db, 'invites', inviteKey(i.email)), { player: i.player, playerKey: playerKey(i.player), createdBy: adminEmail, createdAt: serverTimestamp() });
  }
  await b.commit();
}

export const deleteInvite = (email: string) => deleteDoc(doc(db, 'invites', inviteKey(email)));

export async function getMyInvite(email: string) {
  const s = await getDoc(doc(db, 'invites', inviteKey(email)));
  return s.exists() ? toInvite(s.id, s.data()) : null;
}

/** First sign-in of an invited email: approved claim + own profile + invite removed, then the site rebuild bump. */
export async function redeemInvite(u: AccountUser, inv: Invite) {
  const key = playerKey(inv.player);
  const b = writeBatch(db);
  b.set(doc(db, 'claims', u.uid), {
    player: inv.player, playerKey: key, email: u.email, googleName: u.name.slice(0, 100),
    status: 'approved', createdAt: serverTimestamp(),
  });
  b.set(doc(db, 'profiles', key), { player: inv.player, uid: u.uid, updatedAt: serverTimestamp() });
  b.delete(doc(db, 'invites', inviteKey(inv.email)));
  await b.commit();
  // A separate write: the meta rule checks the claim as it was before the batch.
  await setDoc(doc(db, 'meta', 'state'), { updatedAt: serverTimestamp() }).catch(() => { /* the nightly build picks it up */ });
}

export function explainAccountError(e: unknown): string {
  const code = (e as { code?: string }).code ?? '';
  if (code === 'permission-denied') return 'Немає прав на цю дію (або гравця вже привʼязано).';
  if (code === 'unavailable' || code === 'deadline-exceeded' || !navigator.onLine) return 'Немає зʼєднання — спробуй ще.';
  if (code === 'auth/popup-closed-by-user') return popupClosed();
  return `Помилка: ${code || (e as Error).message}`;
}
