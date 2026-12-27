import fs from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, deleteField, doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

let env: RulesTestEnvironment;
// Firestore auto ids: 20 letters/digits. The rules accept nothing else.
const G1 = 'AbCdEfGhIj0123456789';
const HOST = { uid: 'u-host', email: 'host@x.com' };
const OTHER = { uid: 'u-other', email: 'other@x.com' };
const ADMIN = { uid: 'u-admin', email: 'admin@x.com' };
const STRANGER = { uid: 'u-stranger', email: 'stranger@x.com' };
const NAMED = { uid: 'u-named', email: 'named@x.com' }; // hosts name = the game's «Ведучий»
type User = typeof HOST;

const seat = (player: string, role: string) => ({ player, role, fouls: 0, additional: 0, penalty: 0, protocolAdditional: 0, protocolPenalty: 0 });
const ROLES = ['Мирний', 'Мирний', 'Мирний', 'Шериф', 'Мафія', 'Мирний', 'Дон', 'Мирний', 'Мафія', 'Мирний'];
const game = (who: User, extra: Record<string, unknown> = {}) => ({
  season: 32, date: '2026-12-03', table: 1, gameNumber: 1, host: 'Серпень',
  seats: ROLES.map((r, i) => seat(`P${i + 1}`, r)),
  firstKilled: 6, supportFive: [1, -5], protocol: [], result: 'city', comments: [],
  createdBy: who.uid, createdAt: serverTimestamp(),
  updatedBy: who.uid, updatedAt: serverTimestamp(), ...extra,
});
const as = (u: User) => env.authenticatedContext(u.uid, { email: u.email, email_verified: true }).firestore();

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-family-mafia',
    firestore: { rules: fs.readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
  });
});
afterAll(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'hosts', HOST.email), { name: 'Host', admin: false });
    await setDoc(doc(db, 'hosts', OTHER.email), { name: 'Other', admin: false });
    await setDoc(doc(db, 'hosts', ADMIN.email), { name: 'Admin', admin: true });
    await setDoc(doc(db, 'hosts', NAMED.email), { name: 'Серпень', admin: false });
  });
});

describe('games', () => {
  it('anyone can read', async () => {
    await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'games', G1)));
  });
  it('a host can create a valid game', async () => {
    await assertSucceeds(setDoc(doc(as(HOST), 'games', G1), game(HOST)));
  });
  it('a signed-in non-host cannot create', async () => {
    await assertFails(setDoc(doc(as(STRANGER), 'games', G1), game(STRANGER)));
  });
  it('a guest cannot create', async () => {
    await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'games', G1), game(HOST)));
  });
  it('accepts int protocol and comment slots', async () => {
    await assertSucceeds(setDoc(doc(as(HOST), 'games', G1), game(HOST, {
      protocol: [{ slot: 6, version: 5, color: { slot: 9, black: true } }, { slot: 3, version: null, color: null }],
      comments: [{ slot: 0, text: 'гра' }, { slot: 4, text: 'фол' }],
    })));
  });
  // Regression: a full game (Доп, Опорна 5, comments) with 2+ protocol entries hit the rules' evaluation limit.
  it('a full game with 9 protocol entries, 20 comments and Доп saves', async () => {
    const seats = ROLES.map((r, i) => ({ ...seat(`P${i + 1}`, r), additional: i < 7 ? 0.5 : 0 }));
    await assertSucceeds(setDoc(doc(as(HOST), 'games', G1), game(HOST, {
      seats, supportFive: [1, 8, 10, -5, -7],
      protocol: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((slot) => ({ slot, version: 2, color: { slot: 3, black: true } })),
      comments: Array.from({ length: 20 }, (_, i) => ({ slot: (i % 10) + 1, text: 'коментар' })),
    })));
  });
  it('rejects too many protocol entries or comments', async () => {
    for (const extra of [
      { protocol: Array.from({ length: 10 }, (_, i) => ({ slot: i + 1, version: null, color: null })) },
      { comments: Array.from({ length: 21 }, () => ({ slot: 0, text: 'a' })) },
      { createdByEmail: HOST.email },
    ]) await assertFails(setDoc(doc(as(HOST), 'games', G1), game(HOST, extra)));
  });
  it('rejects a game without a host', async () => {
    await assertFails(setDoc(doc(as(HOST), 'games', G1), game(HOST, { host: '' })));
  });
  it('rejects 9 seats', async () => {
    await assertFails(setDoc(doc(as(HOST), 'games', G1), game(HOST, { seats: game(HOST).seats.slice(0, 9) })));
  });
  it('rejects a custom document id (ids are rendered in the page)', async () => {
    await assertFails(setDoc(doc(as(HOST), 'games', '"><img src=x onerror=alert(1)>'), game(HOST)));
  });
  it('rejects an unknown role', async () => {
    const seats = game(HOST).seats.map((s, i) => (i === 0 ? { ...s, role: 'Шпигун' } : s));
    await assertFails(setDoc(doc(as(HOST), 'games', G1), game(HOST, { seats })));
  });
  it('доп is one of 0.2–1.0 by 0.1 or 1.3', async () => {
    const id = (k: number) => G1.slice(0, 18) + String(k).padStart(2, '0'); // a fresh create each time
    let k = 0;
    for (const ok of [0.2, 0.7, 1, 1.3]) {
      const seats = game(HOST).seats.map((s, i) => (i === 0 ? { ...s, additional: ok } : s));
      await assertSucceeds(setDoc(doc(as(HOST), 'games', id(k++)), game(HOST, { seats })));
    }
    for (const bad of [0.1, 0.25, 1.1, 1.2, 2, -0.5]) {
      const seats = game(HOST).seats.map((s, i) => (i === 0 ? { ...s, additional: bad } : s));
      await assertFails(setDoc(doc(as(HOST), 'games', id(k++)), game(HOST, { seats })));
    }
  });
  it('rejects a seat without a player', async () => {
    const seats = game(HOST).seats.map((s, i) => (i === 9 ? { ...s, player: '' } : s));
    await assertFails(setDoc(doc(as(HOST), 'games', G1), game(HOST, { seats })));
  });
  it('rejects unknown top-level fields', async () => {
    await assertFails(setDoc(doc(as(HOST), 'games', G1), game(HOST, { extra: 1 })));
  });
  it('rejects createdBy of someone else', async () => {
    await assertFails(setDoc(doc(as(HOST), 'games', G1), game(HOST, { createdBy: OTHER.uid })));
  });

  describe('existing game by HOST', () => {
    beforeEach(async () => { await setDoc(doc(as(HOST), 'games', G1), game(HOST)); });
    const edit = (u: User) => updateDoc(doc(as(u), 'games', G1), { result: 'mafia', updatedBy: u.uid, updatedAt: serverTimestamp() });

    it('the author can edit', async () => { await assertSucceeds(edit(HOST)); });
    it('another host cannot edit', async () => { await assertFails(edit(OTHER)); });
    it('an admin can edit', async () => { await assertSucceeds(edit(ADMIN)); });
    it('the host named in the game can edit', async () => { await assertSucceeds(edit(NAMED)); });
    it('the named host cannot rename the host', async () => {
      await assertFails(updateDoc(doc(as(NAMED), 'games', G1), { host: 'Інший', updatedBy: NAMED.uid, updatedAt: serverTimestamp() }));
    });
    it('another host cannot take a game by renaming the host to self', async () => {
      await assertFails(updateDoc(doc(as(OTHER), 'games', G1), { host: 'Other', updatedBy: OTHER.uid, updatedAt: serverTimestamp() }));
    });
    it('nobody can rewrite createdBy', async () => {
      await assertFails(updateDoc(doc(as(ADMIN), 'games', G1), { createdBy: ADMIN.uid, updatedBy: ADMIN.uid, updatedAt: serverTimestamp() }));
    });
    it('the author cannot delete', async () => { await assertFails(deleteDoc(doc(as(HOST), 'games', G1))); });
    it('an admin can delete', async () => { await assertSucceeds(deleteDoc(doc(as(ADMIN), 'games', G1))); });
  });
});

describe('series (marathons)', () => {
  const S1 = 'SeRiEs0123456789abcd';
  const series = (who: User, extra: Record<string, unknown> = {}) => ({
    type: 'marathon', date: '2026-12-05', players: ROLES.map((_, i) => `P${i + 1}`),
    rounds: [{ seats: ROLES.map((_, i) => `P${i + 1}`) }], createdBy: who.uid, createdAt: serverTimestamp(), ...extra,
  });
  it('a host creates and reads one', async () => {
    await assertSucceeds(setDoc(doc(as(HOST), 'series', S1), series(HOST)));
    await assertSucceeds(getDoc(doc(as(OTHER), 'series', S1)));
  });
  it('a non-host cannot create, but anyone reads (the seating is public on /marathons/)', async () => {
    await assertFails(setDoc(doc(as(STRANGER), 'series', S1), series(STRANGER)));
    await assertSucceeds(setDoc(doc(as(HOST), 'series', S1), series(HOST)));
    await assertSucceeds(getDoc(doc(as(STRANGER), 'series', S1)));
    await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'series', S1)));
  });
  it('a minicap is a valid type too', async () => {
    await assertSucceeds(setDoc(doc(as(HOST), 'series', S1), series(HOST, { type: 'minicap' })));
  });
  it('rejects 9 players, a wrong type, 21 games or someone else as author', async () => {
    await assertFails(setDoc(doc(as(HOST), 'series', S1), series(HOST, { players: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] })));
    await assertFails(setDoc(doc(as(HOST), 'series', S1), series(HOST, { type: 'cup' })));
    await assertFails(setDoc(doc(as(HOST), 'series', S1), series(HOST, { rounds: Array.from({ length: 21 }, () => ({ seats: [] })) })));
    await assertFails(setDoc(doc(as(HOST), 'series', S1), series(OTHER)));
  });
  it('the author or an admin deletes it; another host cannot; only substitutions change it', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'series', S1), { ...series(HOST), createdAt: new Date() }); });
    await assertFails(updateDoc(doc(as(HOST), 'series', S1), { date: '2026-12-06' }));
    const sub = { players: ROLES.map((_, i) => (i ? `P${i + 1}` : 'New')), rounds: [{ seats: ROLES.map((_, i) => (i ? `P${i + 1}` : 'New')) }],
      subs: [{ out: 'P1', in: 'New', from: 1 }] };
    await assertSucceeds(updateDoc(doc(as(OTHER), 'series', S1), sub));
    await assertFails(updateDoc(doc(as(STRANGER), 'series', S1), sub));
    await assertFails(updateDoc(doc(as(OTHER), 'series', S1), { ...sub, rounds: [] }));
    await assertFails(deleteDoc(doc(as(OTHER), 'series', S1)));
    await assertSucceeds(deleteDoc(doc(as(ADMIN), 'series', S1)));
  });
  it('any host appends one game; not two, not a rewrite of the played ones, not by a stranger', async () => {
    const base = series(HOST);
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'series', S1), { ...base, createdAt: new Date() }); });
    const one = { seats: [...base.players].reverse() };
    await assertFails(updateDoc(doc(as(STRANGER), 'series', S1), { rounds: [...base.rounds, one], subs: [] }));
    await assertFails(updateDoc(doc(as(OTHER), 'series', S1), { rounds: [...base.rounds, one, one], subs: [] }));
    await assertFails(updateDoc(doc(as(OTHER), 'series', S1), { rounds: [one, one], subs: [] }));
    await assertFails(updateDoc(doc(as(OTHER), 'series', S1), { rounds: [...base.rounds, one], players: one.seats, subs: [] }));
    await assertSucceeds(updateDoc(doc(as(OTHER), 'series', S1), { rounds: [...base.rounds, one], subs: [] }));
  });
  it('stops at 20 games', async () => {
    const twenty = Array.from({ length: 20 }, () => ({ seats: ROLES.map((_, i) => `P${i + 1}`) }));
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'series', S1), { ...series(HOST), rounds: twenty, createdAt: new Date() }); });
    await assertFails(updateDoc(doc(as(HOST), 'series', S1), { rounds: [...twenty, twenty[0]], subs: [] }));
  });
});

describe('game label', () => {
  it('a short label is fine; a long or non-string one is not', async () => {
    await assertSucceeds(setDoc(doc(as(HOST), 'games', G1), game(HOST, { label: 'Марафон · гра 3' })));
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'hosts', HOST.email), { name: 'Host', admin: false }); });
    await assertFails(setDoc(doc(as(HOST), 'games', G1), game(HOST, { label: 'x'.repeat(61) })));
    await assertFails(setDoc(doc(as(HOST), 'games', G1), game(HOST, { label: 5 })));
  });
});

describe('hosts', () => {
  it('a user reads only their own host doc', async () => {
    await assertSucceeds(getDoc(doc(as(HOST), 'hosts', HOST.email)));
    await assertFails(getDoc(doc(as(HOST), 'hosts', OTHER.email)));
  });
  it('nobody writes hosts from the client', async () => {
    await assertFails(setDoc(doc(as(ADMIN), 'hosts', STRANGER.email), { name: 'x', admin: true }));
  });
});

describe('meta/state', () => {
  it('a host bumps updatedAt', async () => {
    await assertSucceeds(setDoc(doc(as(HOST), 'meta', 'state'), { updatedAt: serverTimestamp() }));
  });
  it('a non-host cannot', async () => {
    await assertFails(setDoc(doc(as(STRANGER), 'meta', 'state'), { updatedAt: serverTimestamp() }));
  });
  it('no extra fields', async () => {
    await assertFails(setDoc(doc(as(HOST), 'meta', 'state'), { updatedAt: serverTimestamp(), x: 1 }));
  });
});

const PLAYER = { uid: 'u-player', email: 'player@x.com' };
const RIVAL = { uid: 'u-rival', email: 'rival@x.com' };
const claim = (who: User, extra: Record<string, unknown> = {}) => ({
  player: 'Braun', playerKey: 'braun', email: who.email, googleName: 'B', status: 'pending',
  createdAt: serverTimestamp(), ...extra,
});
const approve = (db: ReturnType<typeof as>, who: User, key = 'braun', player = 'Braun') => {
  const b = writeBatch(db);
  b.update(doc(db, 'claims', who.uid), { status: 'approved', decidedBy: ADMIN.email, decidedAt: serverTimestamp() });
  b.set(doc(db, 'profiles', key), { player, uid: who.uid, updatedAt: serverTimestamp() });
  return b.commit();
};
const seedApproved = (who: User, extra: Record<string, unknown> = {}) =>
  env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'claims', who.uid), { ...claim(who), status: 'approved', createdAt: new Date() });
    await setDoc(doc(db, 'profiles', 'braun'), { player: 'Braun', uid: who.uid, updatedAt: new Date(), ...extra });
  });

describe('claims', () => {
  it('a signed-in user claims a player for themselves', async () => {
    await assertSucceeds(setDoc(doc(as(PLAYER), 'claims', PLAYER.uid), claim(PLAYER)));
  });
  it('not for another uid', async () => {
    await assertFails(setDoc(doc(as(PLAYER), 'claims', RIVAL.uid), claim(PLAYER)));
  });
  it('not with someone else’s email, a non-pending status or extra fields', async () => {
    await assertFails(setDoc(doc(as(PLAYER), 'claims', PLAYER.uid), claim(PLAYER, { email: RIVAL.email })));
    await assertFails(setDoc(doc(as(PLAYER), 'claims', PLAYER.uid), claim(PLAYER, { status: 'approved' })));
    await assertFails(setDoc(doc(as(PLAYER), 'claims', PLAYER.uid), claim(PLAYER, { admin: true })));
  });
  it('a guest cannot claim', async () => {
    await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'claims', PLAYER.uid), claim(PLAYER)));
  });
  it('owner and admin read; others do not', async () => {
    await setDoc(doc(as(PLAYER), 'claims', PLAYER.uid), claim(PLAYER));
    await assertSucceeds(getDoc(doc(as(PLAYER), 'claims', PLAYER.uid)));
    await assertSucceeds(getDoc(doc(as(ADMIN), 'claims', PLAYER.uid)));
    await assertFails(getDoc(doc(as(RIVAL), 'claims', PLAYER.uid)));
    await assertFails(getDoc(doc(as(HOST), 'claims', PLAYER.uid)));
  });
  it('owner cancels or re-claims while pending or rejected', async () => {
    await setDoc(doc(as(PLAYER), 'claims', PLAYER.uid), claim(PLAYER));
    await assertSucceeds(setDoc(doc(as(PLAYER), 'claims', PLAYER.uid), claim(PLAYER, { player: 'Floppy', playerKey: 'floppy' })));
    await updateDoc(doc(as(ADMIN), 'claims', PLAYER.uid), { status: 'rejected', decidedBy: ADMIN.email, decidedAt: serverTimestamp() });
    await assertSucceeds(setDoc(doc(as(PLAYER), 'claims', PLAYER.uid), claim(PLAYER)));
    await assertSucceeds(deleteDoc(doc(as(PLAYER), 'claims', PLAYER.uid)));
  });
  it('owner cannot touch an approved claim', async () => {
    await seedApproved(PLAYER);
    await assertFails(setDoc(doc(as(PLAYER), 'claims', PLAYER.uid), claim(PLAYER, { player: 'Floppy', playerKey: 'floppy' })));
    await assertFails(deleteDoc(doc(as(PLAYER), 'claims', PLAYER.uid)));
  });
  it('only an admin rejects, with their own email', async () => {
    await setDoc(doc(as(PLAYER), 'claims', PLAYER.uid), claim(PLAYER));
    const reject = (who: User, by = who.email) =>
      updateDoc(doc(as(who), 'claims', PLAYER.uid), { status: 'rejected', decidedBy: by, decidedAt: serverTimestamp() });
    await assertFails(reject(HOST));
    await assertFails(reject(PLAYER));
    await assertFails(reject(ADMIN, HOST.email));
    await assertSucceeds(reject(ADMIN));
  });
});

describe('profiles', () => {
  it('admin approves: claim and profile in one batch', async () => {
    await setDoc(doc(as(PLAYER), 'claims', PLAYER.uid), claim(PLAYER));
    await assertSucceeds(approve(as(ADMIN), PLAYER));
  });
  it('approval without a profile, or a profile without approval, fails', async () => {
    await setDoc(doc(as(PLAYER), 'claims', PLAYER.uid), claim(PLAYER));
    await assertFails(updateDoc(doc(as(ADMIN), 'claims', PLAYER.uid), { status: 'approved', decidedBy: ADMIN.email, decidedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(as(ADMIN), 'profiles', 'braun'), { player: 'Braun', uid: PLAYER.uid, updatedAt: serverTimestamp() }));
  });
  it('profile key and player must match the claim', async () => {
    await setDoc(doc(as(PLAYER), 'claims', PLAYER.uid), claim(PLAYER));
    await assertFails(approve(as(ADMIN), PLAYER, 'floppy', 'Braun'));
    await assertFails(approve(as(ADMIN), PLAYER, 'braun', 'Floppy'));
  });
  it('a non-admin cannot approve', async () => {
    await setDoc(doc(as(PLAYER), 'claims', PLAYER.uid), claim(PLAYER));
    await assertFails(approve(as(HOST), PLAYER));
    await assertFails(approve(as(PLAYER), PLAYER));
  });
  it('a second account cannot get the same player', async () => {
    await seedApproved(PLAYER);
    await setDoc(doc(as(RIVAL), 'claims', RIVAL.uid), claim(RIVAL));
    await assertFails(approve(as(ADMIN), RIVAL));
  });
  it('everyone reads profiles', async () => {
    await seedApproved(PLAYER);
    await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'profiles', 'braun')));
  });
  it('owner sets and clears nick and avatar', async () => {
    await seedApproved(PLAYER);
    const ref = doc(as(PLAYER), 'profiles', 'braun');
    await assertSucceeds(updateDoc(ref, { nick: 'Boss', avatar: 'data:image/webp;base64,UklGRg==', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref, { nick: deleteField(), avatar: deleteField(), updatedAt: serverTimestamp() }));
  });
  it('owner limits: nick length, avatar type and size, no other fields', async () => {
    await seedApproved(PLAYER);
    const ref = doc(as(PLAYER), 'profiles', 'braun');
    const up = (d: Record<string, unknown>) => updateDoc(ref, { ...d, updatedAt: serverTimestamp() });
    await assertFails(up({ nick: 'X' }));
    await assertFails(up({ nick: 'X'.repeat(25) }));
    await assertFails(up({ avatar: 'data:image/png;base64,iVBO' }));
    await assertFails(up({ avatar: `data:image/webp;base64,${'A'.repeat(140_000)}` }));
    await assertFails(up({ player: 'Floppy' }));
    await assertFails(up({ uid: RIVAL.uid }));
  });
  it('others cannot edit a profile', async () => {
    await seedApproved(PLAYER);
    await assertFails(updateDoc(doc(as(RIVAL), 'profiles', 'braun'), { nick: 'Boss', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as(HOST), 'profiles', 'braun'), { nick: 'Boss', updatedAt: serverTimestamp() }));
  });
  it('admin resets nick/avatar but cannot set them', async () => {
    await seedApproved(PLAYER, { nick: 'Boss', avatar: 'data:image/webp;base64,UklGRg==' });
    const ref = doc(as(ADMIN), 'profiles', 'braun');
    await assertFails(updateDoc(ref, { nick: 'Admin-made', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref, { nick: deleteField(), avatar: deleteField(), updatedAt: serverTimestamp() }));
  });
  it('admin unlinks: profile and claim deleted together; owner cannot delete', async () => {
    await seedApproved(PLAYER);
    await assertFails(deleteDoc(doc(as(PLAYER), 'profiles', 'braun')));
    const db = as(ADMIN);
    const b = writeBatch(db);
    b.delete(doc(db, 'profiles', 'braun'));
    b.delete(doc(db, 'claims', PLAYER.uid));
    await assertSucceeds(b.commit());
  });
});

describe('invites', () => {
  const invite = (extra: Record<string, unknown> = {}) => ({ player: 'Braun', playerKey: 'braun', createdBy: ADMIN.email, createdAt: serverTimestamp(), ...extra });
  const seedInvite = (email = PLAYER.email, player = 'Braun', playerKey = 'braun') =>
    env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'invites', email), { player, playerKey, createdBy: ADMIN.email, createdAt: new Date() }));
  // What /account/ does on the first sign-in: approved claim + own profile + invite removed + meta bump.
  const redeem = (who: User, key = 'braun', player = 'Braun', inviteId = who.email) => {
    const db = as(who);
    const b = writeBatch(db);
    b.set(doc(db, 'claims', who.uid), claim(who, { status: 'approved', player, playerKey: key }));
    b.set(doc(db, 'profiles', key), { player, uid: who.uid, updatedAt: serverTimestamp() });
    b.delete(doc(db, 'invites', inviteId));
    return b.commit();
  };

  it('only an admin creates an invite, keyed by the lower-cased email, signed with their email', async () => {
    await assertSucceeds(setDoc(doc(as(ADMIN), 'invites', PLAYER.email), invite()));
    await assertFails(setDoc(doc(as(HOST), 'invites', PLAYER.email), invite({ createdBy: HOST.email })));
    await assertFails(setDoc(doc(as(PLAYER), 'invites', PLAYER.email), invite({ createdBy: PLAYER.email })));
    await assertFails(setDoc(doc(as(ADMIN), 'invites', 'Player@x.com'), invite()));
    await assertFails(setDoc(doc(as(ADMIN), 'invites', 'not-an-email'), invite()));
    await assertFails(setDoc(doc(as(ADMIN), 'invites', PLAYER.email), invite({ createdBy: HOST.email })));
    await assertFails(setDoc(doc(as(ADMIN), 'invites', PLAYER.email), invite({ extra: 1 })));
  });
  it('the invitee reads their own invite; others (except admins) do not', async () => {
    await seedInvite();
    await assertSucceeds(getDoc(doc(as(PLAYER), 'invites', PLAYER.email)));
    await assertSucceeds(getDoc(doc(as(ADMIN), 'invites', PLAYER.email)));
    await assertFails(getDoc(doc(as(RIVAL), 'invites', PLAYER.email)));
  });
  it('the invitee redeems: approved claim and own profile in one batch', async () => {
    await seedInvite();
    await assertSucceeds(redeem(PLAYER));
  });
  it('the email case of the account does not matter', async () => {
    await seedInvite();
    const MIXED = { uid: 'u-mixed', email: 'Player@X.com' };
    await assertSucceeds(redeem(MIXED, 'braun', 'Braun', 'player@x.com'));
  });
  it('no invite, another player than invited, or someone else’s invite: no self-approval', async () => {
    await assertFails(redeem(PLAYER));
    await seedInvite();
    await assertFails(redeem(PLAYER, 'floppy', 'Floppy'));
    await assertFails(redeem(RIVAL, 'braun', 'Braun', PLAYER.email));
  });
  it('an approved claim without the profile in the same batch fails', async () => {
    await seedInvite();
    await assertFails(setDoc(doc(as(PLAYER), 'claims', PLAYER.uid), claim(PLAYER, { status: 'approved' })));
  });
  it('a player already linked to another account cannot be taken by an invite', async () => {
    await seedApproved(RIVAL);
    await seedInvite();
    await assertFails(redeem(PLAYER));
  });
  it('a pending claim is replaced by the invited, approved one', async () => {
    await setDoc(doc(as(PLAYER), 'claims', PLAYER.uid), claim(PLAYER, { player: 'Floppy', playerKey: 'floppy' }));
    await seedInvite();
    await assertSucceeds(redeem(PLAYER));
  });
  it('admin or the invitee deletes an invite; others do not', async () => {
    await seedInvite();
    await assertFails(deleteDoc(doc(as(RIVAL), 'invites', PLAYER.email)));
    await assertSucceeds(deleteDoc(doc(as(ADMIN), 'invites', PLAYER.email)));
    await seedInvite();
    await assertSucceeds(deleteDoc(doc(as(PLAYER), 'invites', PLAYER.email)));
  });
});

describe('meta/state by players', () => {
  it('an approved player bumps updatedAt', async () => {
    await seedApproved(PLAYER);
    await assertSucceeds(setDoc(doc(as(PLAYER), 'meta', 'state'), { updatedAt: serverTimestamp() }));
  });
  it('a pending player cannot', async () => {
    await setDoc(doc(as(PLAYER), 'claims', PLAYER.uid), claim(PLAYER));
    await assertFails(setDoc(doc(as(PLAYER), 'meta', 'state'), { updatedAt: serverTimestamp() }));
  });
});

describe('config/club', () => {
  const body = (who: User, extra: Record<string, unknown> = {}) => ({
    tournaments: [{ season: 31, type: 'minicap', name: 'Cup', games: 4, podium: ['A'] }],
    rejectedCandidates: [], gameLimits: {},
    updatedAt: serverTimestamp(), updatedBy: who.uid, ...extra,
  });
  const club = (db: ReturnType<typeof as>) => doc(db, 'config', 'club');

  it('anyone reads', async () => {
    await assertSucceeds(getDoc(club(env.unauthenticatedContext().firestore())));
  });
  it('admin writes', async () => {
    await assertSucceeds(setDoc(club(as(ADMIN)), body(ADMIN)));
  });
  it('a host who is not an admin cannot', async () => {
    await assertFails(setDoc(club(as(HOST)), body(HOST)));
  });
  it('a signed-in stranger and anonymous cannot', async () => {
    await assertFails(setDoc(club(as(STRANGER)), body(STRANGER)));
    await assertFails(setDoc(club(env.unauthenticatedContext().firestore()), body(ADMIN)));
  });
  it('extra keys, wrong types or a forged author are denied', async () => {
    await assertFails(setDoc(club(as(ADMIN)), body(ADMIN, { seasons: [] })));
    await assertFails(setDoc(club(as(ADMIN)), body(ADMIN, { tournaments: 'x' })));
    await assertFails(setDoc(club(as(ADMIN)), body(ADMIN, { gameLimits: [] })));
    await assertFails(setDoc(club(as(ADMIN)), body(ADMIN, { updatedBy: HOST.uid })));
    await assertFails(setDoc(club(as(ADMIN)), body(ADMIN, { updatedByEmail: HOST.email })));
  });
  it('admin cannot delete it', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'config', 'club'), { tournaments: [] }));
    await assertFails(deleteDoc(club(as(ADMIN))));
  });
});

describe('events', () => {
  const body = (who: User, extra: Record<string, unknown> = {}) => ({
    year: 2026, kind: 'tournament', name: 'Cup', date: '2026-02-28', stars: 2, participants: 30,
    results: [{ player: 'A', place: 1 }],
    updatedAt: serverTimestamp(), updatedBy: who.uid, ...extra,
  });
  const ev = (db: ReturnType<typeof as>, id = 'E1') => doc(db, 'events', id);

  it('anyone reads', async () => {
    await assertSucceeds(getDoc(ev(env.unauthenticatedContext().firestore())));
  });
  it('admin creates, updates and deletes', async () => {
    await assertSucceeds(setDoc(ev(as(ADMIN)), body(ADMIN)));
    await assertSucceeds(setDoc(ev(as(ADMIN)), body(ADMIN, { kind: 'series', stars: null, participants: null, date: null })));
    await assertSucceeds(deleteDoc(ev(as(ADMIN))));
  });
  it('a league name (series stages, semifinal, final) is allowed; a bad one is not', async () => {
    await assertSucceeds(setDoc(ev(as(ADMIN)), body(ADMIN, { league: 'Soprano Mafia League 2026' })));
    for (const league of ['', 5, 'x'.repeat(101)]) await assertFails(setDoc(ev(as(ADMIN)), body(ADMIN, { league })));
  });
  it('a season event without optional fields is fine', async () => {
    const { date, stars, participants, ...rest } = body(ADMIN, { kind: 'season' });
    await assertSucceeds(setDoc(ev(as(ADMIN)), rest));
  });
  it('a host who is not an admin, a stranger and anonymous cannot', async () => {
    await assertFails(setDoc(ev(as(HOST)), body(HOST)));
    await assertFails(setDoc(ev(as(STRANGER)), body(STRANGER)));
    await assertFails(setDoc(ev(env.unauthenticatedContext().firestore()), body(ADMIN)));
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'events', 'E2'), { year: 2026 }));
    await assertFails(deleteDoc(ev(as(HOST), 'E2')));
  });
  it('bad fields or a forged author are denied', async () => {
    for (const extra of [
      { kind: 'cup' }, { year: '2026' }, { name: '' }, { results: 'x' }, { stars: '2' },
      { participants: 1.5 }, { date: 5 }, { extra: 1 }, { updatedBy: HOST.uid }, { updatedByEmail: HOST.email },
    ]) await assertFails(setDoc(ev(as(ADMIN)), body(ADMIN, extra)));
  });
  it('documents the build would reject are denied', async () => {
    for (const extra of [
      { year: 1999 }, { year: 2101 }, { stars: 6 }, { stars: -1 }, { stars: null }, { participants: null },
      { participants: 0 }, { date: '"><img src=x onerror=alert(1)>' }, { date: '28.02.2026' },
    ]) await assertFails(setDoc(ev(as(ADMIN)), body(ADMIN, extra)));
  });
});

describe('config/players', () => {
  const ref = (db: ReturnType<typeof as>) => doc(db, 'config', 'players');
  const body = (u: User, extra: Record<string, unknown> = {}) => ({
    players: [{ name: 'Braun', nicknames: ['Браун'] }], updatedAt: serverTimestamp(), updatedBy: u.uid, ...extra,
  });
  it('anyone can read', async () => {
    await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'config', 'players')));
  });
  it('an admin can create and update', async () => {
    await assertSucceeds(setDoc(ref(as(ADMIN)), body(ADMIN)));
    await assertSucceeds(setDoc(ref(as(ADMIN)), body(ADMIN, { players: [] })));
  });
  it('a host who is not admin cannot write', async () => {
    await assertFails(setDoc(ref(as(HOST)), body(HOST)));
  });
  it('a guest cannot write', async () => {
    await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'config', 'players'), body(ADMIN)));
  });
  it('rejects extra keys, a non-list, a forged author and a client timestamp', async () => {
    await assertFails(setDoc(ref(as(ADMIN)), body(ADMIN, { extra: 1 })));
    await assertFails(setDoc(ref(as(ADMIN)), body(ADMIN, { players: 'x' })));
    await assertFails(setDoc(ref(as(ADMIN)), body(ADMIN, { updatedBy: 'someone' })));
    await assertFails(setDoc(ref(as(ADMIN)), body(ADMIN, { updatedByEmail: 'x@x.com' })));
    await assertFails(setDoc(ref(as(ADMIN)), body(ADMIN, { updatedAt: new Date(0) })));
  });
  it('rejects more than 2000 players', async () => {
    const players = Array.from({ length: 2001 }, (_, i) => ({ name: `p${i}`, nicknames: [] }));
    await assertFails(setDoc(ref(as(ADMIN)), body(ADMIN, { players })));
  });
  it('nobody can delete it', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'config', 'players'), { players: [] }));
    await assertFails(deleteDoc(ref(as(ADMIN))));
  });
});

describe('config/federations', () => {
  const ref = (db: ReturnType<typeof as>) => doc(db, 'config', 'federations');
  const body = (u: User, extra: Record<string, unknown> = {}) => ({
    links: { "P.1 / O'Neil": { eg: ['87'] } }, rejected: { Braun: ['imafia:5'] },
    updatedAt: serverTimestamp(), updatedBy: u.uid, ...extra,
  });
  it('anyone can read', async () => {
    await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'config', 'federations')));
  });
  it('an admin can create and update, odd player names included', async () => {
    await assertSucceeds(setDoc(ref(as(ADMIN)), body(ADMIN)));
    await assertSucceeds(setDoc(ref(as(ADMIN)), body(ADMIN, { links: {}, rejected: {} })));
  });
  it('a host who is not admin and a guest cannot write', async () => {
    await assertFails(setDoc(ref(as(HOST)), body(HOST)));
    await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'config', 'federations'), body(ADMIN)));
  });
  it('rejects extra keys, non-maps, a forged author and a client timestamp', async () => {
    await assertFails(setDoc(ref(as(ADMIN)), body(ADMIN, { extra: 1 })));
    await assertFails(setDoc(ref(as(ADMIN)), body(ADMIN, { links: ['x'] })));
    await assertFails(setDoc(ref(as(ADMIN)), body(ADMIN, { rejected: 'x' })));
    await assertFails(setDoc(ref(as(ADMIN)), body(ADMIN, { updatedBy: 'someone' })));
    await assertFails(setDoc(ref(as(ADMIN)), body(ADMIN, { updatedByEmail: 'x@x.com' })));
    await assertFails(setDoc(ref(as(ADMIN)), body(ADMIN, { updatedAt: new Date(0) })));
  });
  it('an admin can store game decisions as a map', async () => {
    await assertSucceeds(setDoc(ref(as(ADMIN)), body(ADMIN, { gameDecisions: { 'eg:716:q-1-2': 'same' } })));
    await assertFails(setDoc(ref(as(ADMIN)), body(ADMIN, { gameDecisions: 'x' })));
  });
  it('nobody can delete it', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'config', 'federations'), { links: {}, rejected: {} }));
    await assertFails(deleteDoc(ref(as(ADMIN))));
  });
});

describe('config/seasons', () => {
  const ref = (db: ReturnType<typeof as>) => doc(db, 'config', 'seasons');
  const body = (u: User, extra: Record<string, unknown> = {}) => ({
    seasons: [{ id: 32, title: 'Season 32', smallLeagueMinGames: 15, startDate: '2026-12-01' }],
    updatedAt: serverTimestamp(), updatedBy: u.uid, ...extra,
  });
  it('anyone can read', async () => {
    await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'config', 'seasons')));
  });
  it('an admin can create and update', async () => {
    await assertSucceeds(setDoc(ref(as(ADMIN)), body(ADMIN)));
    await assertSucceeds(setDoc(ref(as(ADMIN)), body(ADMIN, { seasons: [] })));
  });
  it('a host who is not admin cannot write', async () => {
    await assertFails(setDoc(ref(as(HOST)), body(HOST)));
  });
  it('a guest cannot write', async () => {
    await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'config', 'seasons'), body(ADMIN)));
  });
  it('rejects extra keys, a non-list, a forged author and a client timestamp', async () => {
    await assertFails(setDoc(ref(as(ADMIN)), body(ADMIN, { extra: 1 })));
    await assertFails(setDoc(ref(as(ADMIN)), body(ADMIN, { seasons: 'x' })));
    await assertFails(setDoc(ref(as(ADMIN)), body(ADMIN, { updatedBy: 'someone' })));
    await assertFails(setDoc(ref(as(ADMIN)), body(ADMIN, { updatedByEmail: 'x@x.com' })));
    await assertFails(setDoc(ref(as(ADMIN)), body(ADMIN, { updatedAt: new Date(0) })));
  });
  it('rejects more than 100 seasons', async () => {
    const seasons = Array.from({ length: 101 }, (_, i) => ({ id: 32 + i, title: 'S', smallLeagueMinGames: 15, startDate: '2026-12-01' }));
    await assertFails(setDoc(ref(as(ADMIN)), body(ADMIN, { seasons })));
  });
  it('nobody can delete it', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'config', 'seasons'), { seasons: [] }));
    await assertFails(deleteDoc(ref(as(ADMIN))));
  });
});

describe('appeals', () => {
  // Braun (PLAYER, approved) sits in seat 1 of G1, season 32 which started and is the newest.
  const AID = `${G1}_${PLAYER.uid}`;
  const seasons = (list: { id: number; startDate: string }[]) =>
    env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'config', 'seasons'),
      { seasons: list.map((s) => ({ ...s, title: `Season ${s.id}`, smallLeagueMinGames: 15 })) }));
  const seedGame = (extra: Record<string, unknown> = {}) =>
    env.withSecurityRulesDisabled((ctx) => {
      const g = game(HOST, extra);
      g.seats[0] = seat('Braun', 'Мирний');
      return setDoc(doc(ctx.firestore(), 'games', G1), { ...g, createdAt: new Date(), updatedAt: new Date() });
    });
  const appeal = (extra: Record<string, unknown> = {}) => ({
    gameId: G1, season: 32, date: '2026-12-03', table: 1, gameNumber: 1, host: 'Серпень', seat: 1,
    player: 'Braun', uid: PLAYER.uid, email: PLAYER.email, text: 'Знайшов шерифа', requested: 0.5,
    status: 'pending', createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra,
  });
  const file = (u: User, extra: Record<string, unknown> = {}, id = AID) => setDoc(doc(as(u), 'appeals', id), appeal(extra));
  const decide = (u: User, d: Record<string, unknown>) =>
    updateDoc(doc(as(u), 'appeals', AID), { decidedBy: u.email, decidedAt: serverTimestamp(), updatedAt: serverTimestamp(), ...d });
  const grant = (u: User, d: Record<string, unknown>, additional = 0.5) => {
    const db = as(u);
    const b = writeBatch(db);
    const seats = game(HOST).seats.map((s, i) => (i === 0 ? { ...seat('Braun', 'Мирний'), additional } : s));
    b.update(doc(db, 'games', G1), { seats, updatedBy: u.uid, updatedAt: serverTimestamp() });
    b.update(doc(db, 'appeals', AID), { decidedBy: u.email, decidedAt: serverTimestamp(), updatedAt: serverTimestamp(), ...d });
    return b.commit();
  };

  beforeEach(async () => {
    await seasons([{ id: 32, startDate: '2026-01-01' }]);
    await seedGame();
    await seedApproved(PLAYER);
  });

  it('an approved player files on their own current-season game', async () => {
    await assertSucceeds(file(PLAYER));
  });
  it('id must be gameId_uid', async () => {
    await assertFails(file(PLAYER, {}, `${G1}_${RIVAL.uid}`));
    await assertFails(file(PLAYER, {}, 'whatever'));
  });
  it('not for someone else’s seat or name', async () => {
    await assertFails(file(PLAYER, { seat: 2 }));
    await assertFails(file(PLAYER, { player: 'P2', seat: 2 }));
  });
  it('not without an approved claim', async () => {
    await setDoc(doc(as(RIVAL), 'claims', RIVAL.uid), claim(RIVAL));
    await assertFails(file(RIVAL, { uid: RIVAL.uid, email: RIVAL.email }, `${G1}_${RIVAL.uid}`));
  });
  it('not on an unrated game', async () => {
    await seedGame({ result: 'unrated' });
    await assertFails(file(PLAYER));
  });
  it('not on a past or not-yet-started season', async () => {
    await seasons([{ id: 32, startDate: '2026-01-01' }, { id: 33, startDate: '2026-02-01' }]);
    await assertFails(file(PLAYER));
    await seasons([{ id: 32, startDate: '2099-01-01' }]);
    await assertFails(file(PLAYER));
  });
  it('snapshot must match the game', async () => {
    await assertFails(file(PLAYER, { host: 'Інший' }));
    await assertFails(file(PLAYER, { gameNumber: 2 }));
    await assertFails(file(PLAYER, { season: 33 }));
  });
  it('bad text, amount, status or extra fields are denied', async () => {
    for (const extra of [{ text: '' }, { text: 'x'.repeat(1001) }, { requested: 0 }, { requested: 0.1 }, { requested: 1.1 }, { requested: 1.2 }, { requested: 5.5 },
      { requested: '1' }, { status: 'accepted' }, { granted: 1 }, { extra: 1 }, { email: RIVAL.email }])
      await assertFails(file(PLAYER, extra));
  });
  it('owner and admins read; others do not', async () => {
    await file(PLAYER);
    await assertSucceeds(getDoc(doc(as(PLAYER), 'appeals', AID)));
    await assertSucceeds(getDoc(doc(as(ADMIN), 'appeals', AID)));
    await assertFails(getDoc(doc(as(RIVAL), 'appeals', AID)));
    await assertFails(getDoc(doc(as(HOST), 'appeals', AID)));
  });
  it('owner edits text and amount while pending, nothing else', async () => {
    await file(PLAYER);
    const ref = doc(as(PLAYER), 'appeals', AID);
    await assertSucceeds(updateDoc(ref, { text: 'Інакше', requested: 0.3, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { seat: 2, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { status: 'accepted', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { requested: 9, updatedAt: serverTimestamp() }));
  });
  it('owner withdraws while pending; not after a decision', async () => {
    await file(PLAYER);
    await assertSucceeds(deleteDoc(doc(as(PLAYER), 'appeals', AID)));
    await file(PLAYER);
    await decide(ADMIN, { status: 'rejected' });
    await assertFails(deleteDoc(doc(as(PLAYER), 'appeals', AID)));
    await assertFails(updateDoc(doc(as(PLAYER), 'appeals', AID), { text: 'x', updatedAt: serverTimestamp() }));
  });
  it('admin rejects, with a comment; not with granted or a forged decidedBy', async () => {
    await file(PLAYER);
    await assertFails(decide(ADMIN, { status: 'rejected', granted: 0.5 }));
    await assertFails(decide(ADMIN, { status: 'rejected', decidedBy: HOST.email }));
    await assertSucceeds(decide(ADMIN, { status: 'rejected', adminComment: 'Ні' }));
  });
  it('non-admins cannot decide', async () => {
    await file(PLAYER);
    await assertFails(decide(HOST, { status: 'rejected' }));
    await assertFails(decide(PLAYER, { status: 'rejected' }));
  });
  it('admin accepts with the game written in the same batch', async () => {
    await file(PLAYER);
    await assertFails(decide(ADMIN, { status: 'accepted', granted: 0.5 }));
    await assertFails(grant(ADMIN, { status: 'accepted', granted: 0.4 }));
    await assertSucceeds(grant(ADMIN, { status: 'accepted', granted: 0.5 }));
  });
  it('partial: 0 < granted < requested', async () => {
    await file(PLAYER);
    await assertFails(grant(ADMIN, { status: 'partial', granted: 0.5 }));
    await assertFails(grant(ADMIN, { status: 'partial', granted: 0 }));
    await assertFails(grant(ADMIN, { status: 'partial', granted: 0.15 }, 0.15));
    await assertSucceeds(grant(ADMIN, { status: 'partial', granted: 0.2 }, 0.2));
  });
  it('a decided appeal cannot be decided again', async () => {
    await file(PLAYER);
    await decide(ADMIN, { status: 'rejected' });
    await assertFails(grant(ADMIN, { status: 'accepted', granted: 0.5 }));
  });
  it('admin decides on a past season', async () => {
    await file(PLAYER);
    await seasons([{ id: 32, startDate: '2026-01-01' }, { id: 33, startDate: '2026-02-01' }]);
    await assertSucceeds(decide(ADMIN, { status: 'rejected' }));
  });
  it('admin may delete any appeal', async () => {
    await file(PLAYER);
    await assertSucceeds(deleteDoc(doc(as(ADMIN), 'appeals', AID)));
  });
});

const FIN = { uid: 'u-fin', email: 'fin@x.com' };
const seedFinance = () => env.withSecurityRulesDisabled((ctx) =>
  setDoc(doc(ctx.firestore(), 'hosts', FIN.email), { name: 'Луна', admin: false, finance: true }));

describe('payments', () => {
  beforeEach(seedFinance);
  const cfgRef = (db: ReturnType<typeof as>) => doc(db, 'payments', 'config');
  const cfg = (u: User, extra: Record<string, unknown> = {}) => ({
    prices: { weekday: { 1: 150 }, statuses: { 'С/Ш': 100 }, single: 50, events: {} }, orgPerPlayer: 20,
    statuses: { A: 'С/Ш' }, organizers: [], opening: { A: 100 }, fromDate: '', telegram: {},
    updatedAt: serverTimestamp(), updatedBy: u.uid, updatedByEmail: u.email, ...extra,
  });
  const day = (u: User, extra: Record<string, unknown> = {}) => ({
    eventType: null, marks: { A: { russian: true } }, updatedAt: serverTimestamp(), updatedBy: u.uid, updatedByEmail: u.email, ...extra,
  });
  const rec = (u: User, extra: Record<string, unknown> = {}) => ({
    player: 'A', amount: 150, date: '2026-12-01', note: '', createdAt: serverTimestamp(), createdBy: u.uid, createdByEmail: u.email, ...extra,
  });

  it('only finance users read and write the config', async () => {
    await assertSucceeds(setDoc(cfgRef(as(FIN)), cfg(FIN)));
    await assertSucceeds(getDoc(cfgRef(as(FIN))));
    await assertSucceeds(setDoc(cfgRef(as(FIN)), cfg(FIN, { fromDate: '2026-10-01' })));
    await assertFails(getDoc(cfgRef(as(ADMIN))));
    await assertFails(setDoc(cfgRef(as(ADMIN)), cfg(ADMIN)));
    await assertFails(getDoc(cfgRef(as(HOST))));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'payments', 'config')));
    await assertFails(setDoc(cfgRef(as(HOST)), cfg(HOST)));
    await assertFails(setDoc(cfgRef(as(FIN)), cfg(FIN, { extra: 1 })));
    await assertFails(setDoc(cfgRef(as(FIN)), cfg(FIN, { fromDate: 'soon' })));
    await assertFails(setDoc(cfgRef(as(FIN)), cfg(FIN, { updatedBy: 'x' })));
    await assertFails(deleteDoc(cfgRef(as(FIN))));
  });
  it('config: orgPerPlayer is a number in 0..100000', async () => {
    await assertSucceeds(setDoc(cfgRef(as(FIN)), cfg(FIN, { orgPerPlayer: 0 })));
    await assertSucceeds(setDoc(cfgRef(as(FIN)), cfg(FIN, { orgPerPlayer: 100000 })));
    await assertFails(setDoc(cfgRef(as(FIN)), cfg(FIN, { orgPerPlayer: -1 })));
    await assertFails(setDoc(cfgRef(as(FIN)), cfg(FIN, { orgPerPlayer: 100001 })));
    await assertFails(setDoc(cfgRef(as(FIN)), cfg(FIN, { orgPerPlayer: '20' })));
  });
  it('days: eventPrice is a number in 0..100000', async () => {
    await assertSucceeds(setDoc(doc(as(FIN), 'paymentDays', '2026-12-02'), day(FIN, { eventType: 'marathon', eventPrice: 0 })));
    await assertSucceeds(setDoc(doc(as(FIN), 'paymentDays', '2026-12-02'), day(FIN, { eventType: 'marathon', eventPrice: 100000 })));
    await assertFails(setDoc(doc(as(FIN), 'paymentDays', '2026-12-02'), day(FIN, { eventType: 'marathon', eventPrice: -5 })));
    await assertFails(setDoc(doc(as(FIN), 'paymentDays', '2026-12-02'), day(FIN, { eventType: 'marathon', eventPrice: 100001 })));
    await assertFails(setDoc(doc(as(FIN), 'paymentDays', '2026-12-02'), day(FIN, { eventType: 'marathon', eventPrice: '300' })));
  });
  it('unauthenticated users cannot read or write days and records', async () => {
    await assertSucceeds(setDoc(doc(as(FIN), 'paymentDays', '2026-12-01'), day(FIN)));
    const id = 'R0000000000000000001';
    await assertSucceeds(setDoc(doc(as(FIN), 'paymentRecords', id), rec(FIN)));
    const anon = env.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anon, 'paymentDays', '2026-12-01')));
    await assertFails(setDoc(doc(anon, 'paymentDays', '2026-12-02'), day(FIN)));
    await assertFails(getDoc(doc(anon, 'paymentRecords', id)));
    await assertFails(setDoc(doc(anon, 'paymentRecords', 'R0000000000000000002'), rec(FIN)));
    await assertFails(deleteDoc(doc(anon, 'paymentRecords', id)));
  });
  it('days: finance only, date ids, known event types, optional price and organizer', async () => {
    await assertSucceeds(setDoc(doc(as(FIN), 'paymentDays', '2026-12-01'), day(FIN)));
    await assertSucceeds(setDoc(doc(as(FIN), 'paymentDays', '2026-12-02'), day(FIN, { eventType: 'marathon', eventPrice: 300, organizer: 'Луна' })));
    await assertFails(setDoc(doc(as(FIN), 'paymentDays', '2026-12-03'), day(FIN, { eventType: 'party' })));
    await assertFails(setDoc(doc(as(FIN), 'paymentDays', '2026-12-03'), day(FIN, { extra: 1 })));
    await assertFails(setDoc(doc(as(FIN), 'paymentDays', 'tuesday'), day(FIN)));
    await assertFails(setDoc(doc(as(ADMIN), 'paymentDays', '2026-12-01'), day(ADMIN)));
    await assertFails(getDoc(doc(as(ADMIN), 'paymentDays', '2026-12-01')));
    await assertFails(setDoc(doc(as(HOST), 'paymentDays', '2026-12-01'), day(HOST)));
    await assertFails(getDoc(doc(as(HOST), 'paymentDays', '2026-12-01')));
    await assertSucceeds(deleteDoc(doc(as(FIN), 'paymentDays', '2026-12-01')));
  });
  it('records: finance adds and deletes, nobody edits', async () => {
    const id = 'R0000000000000000001';
    await assertSucceeds(setDoc(doc(as(FIN), 'paymentRecords', id), rec(FIN)));
    await assertSucceeds(getDoc(doc(as(FIN), 'paymentRecords', id)));
    await assertFails(setDoc(doc(as(FIN), 'paymentRecords', 'R2'), rec(FIN, { amount: 0 })));
    await assertFails(setDoc(doc(as(FIN), 'paymentRecords', 'R3'), rec(FIN, { createdByEmail: 'x@x.com' })));
    await assertFails(setDoc(doc(as(FIN), 'paymentRecords', 'R4'), rec(FIN, { extra: 1 })));
    await assertFails(setDoc(doc(as(ADMIN), 'paymentRecords', 'R5'), rec(ADMIN)));
    await assertFails(setDoc(doc(as(HOST), 'paymentRecords', 'R5'), rec(HOST)));
    await assertFails(updateDoc(doc(as(FIN), 'paymentRecords', id), { amount: 1 }));
    await assertFails(getDoc(doc(as(ADMIN), 'paymentRecords', id)));
    await assertFails(getDoc(doc(as(HOST), 'paymentRecords', id)));
    await assertFails(deleteDoc(doc(as(ADMIN), 'paymentRecords', id)));
    await assertSucceeds(deleteDoc(doc(as(FIN), 'paymentRecords', id)));
  });
});

describe('cash', () => {
  beforeEach(seedFinance);
  const entry = (u: User, extra: Record<string, unknown> = {}) => ({
    date: '2026-12-05', kind: 'expense', amount: 8000, method: 'cash', category: 'Оренда', note: '',
    createdAt: serverTimestamp(), createdBy: u.uid, createdByEmail: u.email,
    updatedAt: serverTimestamp(), updatedBy: u.uid, updatedByEmail: u.email, ...extra,
  });
  const stampOf = (u: User) => ({ updatedAt: serverTimestamp(), updatedBy: u.uid, updatedByEmail: u.email });
  const rec = (u: User, extra: Record<string, unknown> = {}) => ({
    player: 'A', amount: 150, date: '2026-12-01', note: '', createdAt: serverTimestamp(), createdBy: u.uid, createdByEmail: u.email, ...extra,
  });
  const cashCfg = (u: User, extra: Record<string, unknown> = {}) => ({
    opening: { cash: 100, card: 50.5 }, accounts: [{ name: 'Монобанк', amount: 10, inCard: true }], ...stampOf(u), ...extra,
  });

  it('only finance reads and writes cash entries', async () => {
    const ref = (u: User) => doc(as(u), 'cashEntries', 'E1');
    await assertSucceeds(setDoc(ref(FIN), entry(FIN)));
    await assertSucceeds(getDoc(ref(FIN)));
    await assertFails(getDoc(ref(ADMIN)));
    await assertFails(getDoc(ref(HOST)));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'cashEntries', 'E1')));
    await assertFails(setDoc(doc(as(ADMIN), 'cashEntries', 'E2'), entry(ADMIN)));
    await assertFails(setDoc(doc(as(HOST), 'cashEntries', 'E2'), entry(HOST)));
    await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'cashEntries', 'E2'), entry(FIN)));
    await assertSucceeds(updateDoc(ref(FIN), { amount: 200, ...stampOf(FIN) }));
    await assertFails(updateDoc(ref(FIN), { amount: 300 }));
    await assertFails(updateDoc(ref(FIN), { createdBy: 'x', ...stampOf(FIN) }));
    await assertFails(updateDoc(ref(ADMIN), { amount: 300, ...stampOf(ADMIN) }));
    await assertFails(deleteDoc(ref(ADMIN)));
    await assertSucceeds(deleteDoc(ref(FIN)));
  });
  it('entry shape', async () => {
    let n = 0;
    const put = (extra: Record<string, unknown>) => setDoc(doc(as(FIN), 'cashEntries', `S${++n}`), entry(FIN, extra));
    await assertSucceeds(put({ kind: 'transfer', method: 'card', amount: 0.5, category: 'Переміщення', note: 'x'.repeat(200) }));
    await assertSucceeds(put({ kind: 'income', amount: 1000000 }));
    await assertFails(put({ kind: 'gift' }));
    await assertFails(put({ method: 'crypto' }));
    await assertFails(put({ amount: 0 }));
    await assertFails(put({ amount: 1000001 }));
    await assertFails(put({ amount: '100' }));
    await assertFails(put({ date: '15.12.2026' }));
    await assertFails(put({ note: 'x'.repeat(201) }));
    await assertFails(put({ category: '' }));
    await assertFails(put({ category: 'x'.repeat(61) }));
    await assertFails(put({ x: 1 }));
    await assertFails(put({ createdBy: 'someone' }));
  });
  it('cash config', async () => {
    const ref = (u: User) => doc(as(u), 'payments', 'cash');
    await assertSucceeds(setDoc(ref(FIN), cashCfg(FIN)));
    await assertSucceeds(getDoc(ref(FIN)));
    await assertSucceeds(setDoc(ref(FIN), cashCfg(FIN, { opening: { cash: -20, card: 0 }, accounts: [] })));
    await assertFails(getDoc(ref(ADMIN)));
    await assertFails(setDoc(ref(ADMIN), cashCfg(ADMIN)));
    await assertFails(setDoc(ref(FIN), cashCfg(FIN, { x: 1 })));
    await assertFails(setDoc(ref(FIN), cashCfg(FIN, { opening: 5 })));
    await assertFails(setDoc(ref(FIN), cashCfg(FIN, { opening: { cash: '5', card: 0 } })));
    await assertFails(setDoc(ref(FIN), cashCfg(FIN, { opening: { cash: 5, card: 0, eur: 1 } })));
    await assertFails(setDoc(ref(FIN), cashCfg(FIN, { accounts: Array(31).fill({ name: 'a', amount: 1, inCard: false }) })));
    await assertFails(setDoc(ref(FIN), cashCfg(FIN, { updatedBy: 'x' })));
    await assertFails(deleteDoc(ref(FIN)));
  });
  it('repayment method', async () => {
    const id = 'R0000000000000000009';
    const ref = (u: User) => doc(as(u), 'paymentRecords', id);
    await assertSucceeds(setDoc(ref(FIN), rec(FIN, { method: 'card' })));
    await assertFails(setDoc(doc(as(FIN), 'paymentRecords', 'R10'), rec(FIN, { method: 'x' })));
    await assertSucceeds(updateDoc(ref(FIN), { method: 'cash', ...stampOf(FIN) }));
    await assertFails(updateDoc(ref(FIN), { method: 'x', ...stampOf(FIN) }));
    await assertFails(updateDoc(ref(FIN), { method: 'card' }));
    await assertFails(updateDoc(ref(FIN), { amount: 1, ...stampOf(FIN) }));
    await assertFails(updateDoc(ref(FIN), { method: 'card', amount: 1, ...stampOf(FIN) }));
    await assertFails(updateDoc(ref(ADMIN), { method: 'card', ...stampOf(ADMIN) }));
  });
});

describe('playerDebts', () => {
  beforeEach(seedFinance);
  const debts = (u: User, extra: Record<string, unknown> = {}) => ({
    player: 'Braun', debt: 150, opening: 0, evenings: [{ date: '2026-12-01', due: 150 }], records: [],
    updatedAt: serverTimestamp(), updatedBy: u.uid, updatedByEmail: u.email, ...extra,
  });
  const seed = (key: string, player = 'Braun') => env.withSecurityRulesDisabled((ctx) =>
    setDoc(doc(ctx.firestore(), 'playerDebts', key), { player, debt: 1, opening: 0, evenings: [], records: [], updatedAt: new Date(), updatedBy: FIN.uid, updatedByEmail: FIN.email }));

  it('finance users write and read; the stamp and shape are enforced', async () => {
    await assertSucceeds(setDoc(doc(as(FIN), 'playerDebts', 'braun'), debts(FIN)));
    await assertSucceeds(getDoc(doc(as(FIN), 'playerDebts', 'braun')));
    await assertFails(setDoc(doc(as(FIN), 'playerDebts', 'braun'), debts(FIN, { extra: 1 })));
    await assertFails(setDoc(doc(as(FIN), 'playerDebts', 'braun'), debts(FIN, { updatedBy: 'x' })));
    await assertFails(setDoc(doc(as(FIN), 'playerDebts', 'braun'), debts(FIN, { updatedAt: new Date() })));
    await assertFails(setDoc(doc(as(FIN), 'playerDebts', 'braun'), debts(FIN, { debt: 'lots' })));
    await assertFails(deleteDoc(doc(as(FIN), 'playerDebts', 'braun')));
    await assertFails(setDoc(doc(as(FIN), 'playerDebts', 'braun'), debts(FIN, { player: '' })));
    await assertFails(setDoc(doc(as(FIN), 'playerDebts', 'braun'), debts(FIN, { player: 'x'.repeat(61) })));
    await assertSucceeds(setDoc(doc(as(FIN), 'playerDebts', 'braun'), debts(FIN, { player: 'x'.repeat(60) })));
  });
  it('a finance user writes 50 snapshots in one batch', async () => {
    const db = as(FIN);
    const batch = writeBatch(db);
    for (let i = 0; i < 50; i++) batch.set(doc(db, 'playerDebts', `p${i}`), debts(FIN, { player: `P${i}` }));
    await assertSucceeds(batch.commit());
  });
  it('admins without finance and hosts are denied', async () => {
    await seed('braun');
    await assertFails(setDoc(doc(as(ADMIN), 'playerDebts', 'braun'), debts(ADMIN)));
    await assertFails(getDoc(doc(as(ADMIN), 'playerDebts', 'braun')));
    await assertFails(setDoc(doc(as(HOST), 'playerDebts', 'braun'), debts(HOST)));
    await assertFails(getDoc(doc(as(HOST), 'playerDebts', 'braun')));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'playerDebts', 'braun')));
  });
  it('an approved player reads only their own, and cannot write', async () => {
    await seed('braun');
    await seed('other', 'Other');
    await seedApproved(PLAYER);
    await assertSucceeds(getDoc(doc(as(PLAYER), 'playerDebts', 'braun')));
    await assertFails(getDoc(doc(as(PLAYER), 'playerDebts', 'other')));
    await assertFails(setDoc(doc(as(PLAYER), 'playerDebts', 'braun'), debts(PLAYER)));
    await assertFails(deleteDoc(doc(as(PLAYER), 'playerDebts', 'braun')));
  });
  it('an approved claim with the matching key but another player name cannot read', async () => {
    await seed('braun', 'Somebody Else');
    await seedApproved(PLAYER);
    await assertFails(getDoc(doc(as(PLAYER), 'playerDebts', 'braun')));
  });
  it('a pending claim cannot read', async () => {
    await seed('braun');
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), 'claims', PLAYER.uid), { ...claim(PLAYER), createdAt: new Date() }));
    await assertFails(getDoc(doc(as(PLAYER), 'playerDebts', 'braun')));
  });
});

describe('subs', () => {
  beforeEach(seedFinance);
  const created = (u: User) => ({ createdAt: serverTimestamp(), createdBy: u.uid, createdByEmail: u.email });
  const stampOf = (u: User) => ({ updatedAt: serverTimestamp(), updatedBy: u.uid, updatedByEmail: u.email });
  const sub = (u: User, extra: Record<string, unknown> = {}) => ({
    player: 'Seezov', type: 'Стандарт', bought: '2026-12-01', price: 1850, evenings: 17, days: 30, method: 'card',
    receiver: 'Луна', freeze: '', before: 0, note: '', ...created(u), ...stampOf(u), ...extra,
  });
  const grant = (u: User, extra: Record<string, unknown> = {}) => ({
    player: 'Floppy', count: 68, reason: 'Переплата', given: '2026-12-01', until: '2026-12-31', ...created(u), ...stampOf(u), ...extra,
  });

  it('only finance reads and writes subscriptions', async () => {
    const ref = (u: User) => doc(as(u), 'subscriptions', 'S1');
    await assertSucceeds(setDoc(ref(FIN), sub(FIN)));
    await assertSucceeds(getDoc(ref(FIN)));
    await assertFails(getDoc(ref(ADMIN)));
    await assertFails(getDoc(ref(HOST)));
    await assertFails(setDoc(doc(as(ADMIN), 'subscriptions', 'S2'), sub(ADMIN)));
    await assertSucceeds(updateDoc(ref(FIN), { freeze: '2026-12-10', ...stampOf(FIN) }));
    await assertFails(updateDoc(ref(FIN), { freeze: '2026-12-11' }));
    await assertFails(updateDoc(ref(FIN), { createdBy: 'x', ...stampOf(FIN) }));
    await assertFails(deleteDoc(ref(ADMIN)));
    await assertSucceeds(deleteDoc(ref(FIN)));
  });
  it('subscription shape', async () => {
    let n = 0;
    const put = (extra: Record<string, unknown>) => setDoc(doc(as(FIN), 'subscriptions', `T${++n}`), sub(FIN, extra));
    await assertSucceeds(put({ type: 'Винагорода', price: 0, method: 'cash', freeze: '2026-12-05', before: 3, note: 'x'.repeat(200) }));
    await assertFails(put({ method: 'x' }));
    await assertFails(put({ price: -1 }));
    await assertFails(put({ evenings: 0 }));
    await assertFails(put({ evenings: 1.5 }));
    await assertFails(put({ before: -1 }));
    await assertFails(put({ freeze: '10.12' }));
    await assertFails(put({ bought: '' }));
    await assertFails(put({ player: '' }));
    await assertFails(put({ x: 1 }));
    await assertFails(put({ createdBy: 'someone' }));
  });
  it('free-evening grants', async () => {
    const ref = (u: User) => doc(as(u), 'freeGrants', 'G1');
    await assertSucceeds(setDoc(ref(FIN), grant(FIN)));
    await assertSucceeds(getDoc(ref(FIN)));
    await assertFails(getDoc(ref(HOST)));
    await assertFails(setDoc(doc(as(ADMIN), 'freeGrants', 'G2'), grant(ADMIN)));
    await assertFails(setDoc(doc(as(FIN), 'freeGrants', 'G3'), grant(FIN, { count: 0 })));
    await assertFails(setDoc(doc(as(FIN), 'freeGrants', 'G4'), grant(FIN, { until: '' })));
    await assertFails(setDoc(doc(as(FIN), 'freeGrants', 'G5'), grant(FIN, { reason: 'x'.repeat(101) })));
    await assertFails(setDoc(doc(as(FIN), 'freeGrants', 'G6'), grant(FIN, { x: 1 })));
    await assertSucceeds(updateDoc(ref(FIN), { count: 5, ...stampOf(FIN) }));
    await assertFails(updateDoc(ref(FIN), { createdBy: 'x', ...stampOf(FIN) }));
    await assertSucceeds(deleteDoc(ref(FIN)));
  });
});
