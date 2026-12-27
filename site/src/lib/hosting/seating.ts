// Seating for a marathon, series or minicap on one table: 10 players, every game a different seat for each of them.
// A random Latin square: game g, seat s → player perm[(row[g] + col[s]) % 10]. Within each block of 10 games
// every player sits on every seat exactly once; an 11th game starts a fresh square.

export const SEATS = 10;
export type SeriesType = 'marathon' | 'series' | 'minicap';
export const SERIES_TYPES: SeriesType[] = ['marathon', 'series', 'minicap'];
export const SERIES_LABEL: Record<SeriesType, string> = { marathon: 'Марафон', series: 'Серія', minicap: 'Мінікап' };
export const MAX_SERIES_GAMES = 20;

function shuffled(n: number, rand: () => number): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Games × seats (index = seat − 1) of player names. */
export function seating(players: string[], games: number, rand: () => number = Math.random): string[][] {
  if (players.length !== SEATS) throw new Error(`Потрібно рівно ${SEATS} гравців`);
  const out: string[][] = [];
  while (out.length < games) {
    const perm = shuffled(SEATS, rand), row = shuffled(SEATS, rand), col = shuffled(SEATS, rand);
    for (let g = 0; g < SEATS && out.length < games; g++) {
      out.push(Array.from({ length: SEATS }, (_, s) => players[perm[(row[g] + col[s]) % SEATS]]));
    }
  }
  return out;
}

/** «Марафон · гра 3»: the label the game gets on /host/ and on the games page. */
export const seriesGameLabel = (type: SeriesType, game: number) => `${SERIES_LABEL[type]} · гра ${game}`;

export interface Sub { out: string; in: string; from: number }

/** One more game for a saved seating: within the current block of 10 games every player (a substitute counts as the one
 * they replaced) gets a seat they have not had yet, so the block stays a Latin square; game 11, 21… starts afresh. */
export function extraRound(rounds: string[][], players: string[], subs: Sub[] = [], rand: () => number = Math.random): string[] {
  if (players.length !== SEATS) throw new Error(`Потрібно рівно ${SEATS} гравців`);
  if (rounds.length >= MAX_SERIES_GAMES) throw new Error(`Не більше ${MAX_SERIES_GAMES} ігор`);
  const now = (name: string) => {
    let n = name;
    for (const s of subs) if (s.out === n) n = s.in;
    return n;
  };
  const block = rounds.slice(rounds.length - (rounds.length % SEATS));
  const used = new Map(players.map((p) => [p, new Set<number>()]));
  for (const r of block) r.forEach((name, seat) => used.get(now(name))?.add(seat));
  // Random perfect matching player → free seat (Kuhn's augmenting paths); a Latin rectangle always extends.
  const order = shuffled(SEATS, rand), seatsOrder = shuffled(SEATS, rand);
  const owner: (number | undefined)[] = Array(SEATS).fill(undefined);
  const tryPlace = (pi: number, seen: Set<number>): boolean => {
    for (const s of seatsOrder) {
      if (used.get(players[pi])!.has(s) || seen.has(s)) continue;
      seen.add(s);
      if (owner[s] === undefined || tryPlace(owner[s]!, seen)) { owner[s] = pi; return true; }
    }
    return false;
  };
  for (const pi of order) if (!tryPlace(pi, new Set())) throw new Error('Не вдалося розсадити ще одну гру');
  return owner.map((pi) => players[pi!]);
}

/** A substitution: [incoming] takes [outgoing]'s seats from game [from] (1-based) on, so seats stay unique. */
export function substitute(rounds: string[][], players: string[], outgoing: string, incoming: string, from: number) {
  if (!incoming.trim() || incoming === outgoing) throw new Error('Вкажіть, хто заходить');
  if (players.some((p) => p.toLowerCase() === incoming.toLowerCase())) throw new Error(`«${incoming}» уже грає в цьому марафоні`);
  if (from < 1 || from > rounds.length) throw new Error('Невірний номер гри');
  return {
    rounds: rounds.map((r, g) => (g + 1 >= from ? r.map((p) => (p === outgoing ? incoming : p)) : r)),
    players: players.map((p) => (p === outgoing ? incoming : p)),
  };
}

const escHtml = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Seats × games table (a row per seat, a column per game), used on /host/ and /marathons/. */
export const seatingTable = (rounds: string[][]) => `<table class="s-table"><thead><tr><th>Місце</th>${
  rounds.map((_, g) => `<th>Гра ${g + 1}</th>`).join('')}</tr></thead><tbody>${
  Array.from({ length: SEATS }, (_, s) => `<tr><th>${s + 1}</th>${
    rounds.map((r) => `<td data-p="${escHtml(r[s])}">${escHtml(r[s])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

export interface PublicSeries { type: SeriesType; date: string; players: string[]; rounds: string[][]; subs: Sub[] }

type RestValue = { stringValue?: string; integerValue?: string; arrayValue?: { values?: RestValue[] }; mapValue?: { fields?: Record<string, RestValue> } };
const arr = (v?: RestValue) => v?.arrayValue?.values ?? [];
const str = (v?: RestValue) => v?.stringValue ?? '';

/** Saved seatings from the Firestore REST list (public read), for /marathons/. */
export function parseSeriesRest(json: unknown): PublicSeries[] {
  const docs = (json as { documents?: { fields?: Record<string, RestValue> }[] })?.documents ?? [];
  return docs.flatMap(({ fields: f = {} }): PublicSeries[] => {
    const type = str(f.type);
    if (!(SERIES_TYPES as string[]).includes(type)) return [];
    return [{
      type: type as SeriesType, date: str(f.date),
      players: arr(f.players).map(str),
      rounds: arr(f.rounds).map((r) => arr(r.mapValue?.fields?.seats).map(str)),
      subs: arr(f.subs).map((s) => {
        const x = s.mapValue?.fields ?? {};
        return { out: str(x.out), in: str(x.in), from: Number(x.from?.integerValue ?? 0) };
      }),
    }];
  }).sort((a, b) => a.date.localeCompare(b.date));
}
