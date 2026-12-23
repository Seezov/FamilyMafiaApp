import { ROLES, type FormSeat, type FormState, type GameDoc, type Role } from './types';

export type DocBody = Omit<GameDoc, 'createdBy' | 'createdAt' | 'updatedBy' | 'updatedAt'>;

/** Trim and collapse inner whitespace — "Іван  Петров" and "Іван Петров" are one player. */
export const normalizeName = (s: string) => s.trim().replace(/\s+/g, ' ');

/**
 * The roster's display name for a typed name or nickname (any case), so a saved game always
 * carries the same name as the player's profile (appeals match seats by that name).
 * `aliases`: lower-cased name or nickname → display name. Unknown names are kept as typed.
 */
export const canonicalName = (s: string, aliases: Map<string, string>) => {
  const n = normalizeName(s);
  return aliases.get(n.toLowerCase()) ?? n;
};

export const parseNumber = (s: string) => {
  const v = Number.parseFloat(s.replace(',', '.'));
  return Number.isFinite(v) ? v : 0;
};
const neg = (s: string) => -Math.abs(parseNumber(s)) || 0; // `|| 0` turns -0 into 0
const show = (v: number) => (v === 0 ? '' : String(Math.abs(v)));

const emptySeat = (): FormSeat => ({
  player: '', role: 'Мирний', fouls: 0, additional: '', penalty: '', protocolAdditional: '', protocolPenalty: '',
});

export const emptyForm = (season: number | null, date: string): FormState => ({
  season, date, table: 1, gameNumber: null, host: '',
  seats: Array.from({ length: 10 }, emptySeat),
  firstKilled: 0, supportFive: [], protocol: [], result: null, comments: [],
});

export function formToDoc(f: FormState): DocBody {
  return {
    season: f.season ?? 0, date: f.date, table: f.table, gameNumber: f.gameNumber ?? 0, host: f.host.trim(),
    seats: f.seats.map((s) => ({
      player: normalizeName(s.player), role: s.role, fouls: s.fouls,
      additional: parseNumber(s.additional), penalty: neg(s.penalty),
      protocolAdditional: parseNumber(s.protocolAdditional), protocolPenalty: neg(s.protocolPenalty),
    })),
    firstKilled: f.firstKilled,
    supportFive: f.supportFive.filter((x) => x !== 0),
    protocol: f.protocol,
    result: f.result ?? 'unrated',
    comments: f.comments.map((c) => ({ slot: c.slot, text: c.text.trim() })).filter((c) => c.text),
    ...(f.label?.trim() ? { label: f.label.trim() } : {}),
  };
}

export function docToForm(d: GameDoc): FormState {
  return {
    season: d.season, date: d.date, table: d.table, gameNumber: d.gameNumber, host: d.host,
    seats: d.seats.map((s) => ({
      player: s.player, role: s.role, fouls: s.fouls,
      additional: s.additional ? String(s.additional) : '', penalty: show(s.penalty),
      protocolAdditional: s.protocolAdditional ? String(s.protocolAdditional) : '', protocolPenalty: show(s.protocolPenalty),
    })),
    firstKilled: d.firstKilled, supportFive: [...d.supportFive], protocol: d.protocol.map((p) => ({ ...p })),
    result: d.result, comments: d.comments.map((c) => ({ ...c })), label: d.label ?? '',
  };
}

/**
 * A seat given Доп or штраф gets an empty comment row for it, placed in seat order among the seat rows
 * (whole-game rows, slot 0, stay where they are); taken away again, its row goes if still empty.
 */
export function syncSeatComment(comments: FormState['comments'], slot: number, needed: boolean): FormState['comments'] {
  const has = comments.some((c) => c.slot === slot);
  if (!needed) return comments.filter((c) => c.slot !== slot || c.text.trim());
  if (has) return comments;
  const at = comments.findIndex((c) => c.slot > slot);
  const row = { slot, text: '' };
  return at < 0 ? [...comments, row] : [...comments.slice(0, at), row, ...comments.slice(at)];
}

export const nextGameNumber = (games: Pick<GameDoc, 'date' | 'table' | 'gameNumber'>[], date: string, table: 1 | 2) =>
  1 + Math.max(0, ...games.filter((g) => g.date === date && g.table === table).map((g) => g.gameNumber));

export const draftKey = (gameId: string | null) => `fm-host-draft:${gameId ?? 'new'}`;

/** The club evening a moment belongs to: games after midnight count for the day before. */
export function eveningDate(now: Date = new Date()): string {
  const d = new Date(now.getTime() - 6 * 3600_000);
  return d.toLocaleDateString('sv-SE'); // yyyy-mm-dd, local
}

/** A draft remembers which server version it was started from (null for a new game). */
export const wrapDraft = (form: FormState, base: number | null) => JSON.stringify({ v: 1, base, form });

/**
 * The draft to restore, or null. An edit draft is dropped once the game changed on the
 * server (it would silently overwrite that change); a new-game draft from another
 * evening is dropped too.
 */
export function pickDraft(raw: string | null, serverMillis: number | null, evening: string): FormState | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as { v?: number; base?: number | null; form?: FormState };
    if (d.v !== 1 || !d.form) return null;
    if (serverMillis === null) return d.base === null && d.form.date === evening ? d.form : null;
    return d.base === serverMillis ? d.form : null;
  } catch {
    return null;
  }
}

const ROLE_LIMIT: Record<Role, number> = { 'Мирний': 6, 'Мафія': 2, 'Дон': 1, 'Шериф': 1 };
/** The role a tap on seat [i] switches to: the next one in ROLES order that still has room among the other seats
 * (2 mafia already seated → a civilian goes on to Дон); Мирний is never skipped, so any role can always go back to
 * it. When none has room (a civilian in a complete game being corrected) it
 * still moves to the next role, so roles can be swapped; validation blocks saving until the counts add up again. */
export function nextRole(roles: Role[], i: number): Role {
  const used = (r: Role) => roles.filter((x, j) => j !== i && x === r).length;
  const k = ROLES.indexOf(roles[i]);
  for (let step = 1; step < ROLES.length; step++) {
    const r = ROLES[(k + step) % ROLES.length];
    if (r === 'Мирний' || used(r) < ROLE_LIMIT[r]) return r;
  }
  return ROLES[(k + 1) % ROLES.length];
}
