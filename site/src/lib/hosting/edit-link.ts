// «Редагувати» on /season/N/games/: a game card's id (games_export.dart / live-games.ts: `g-<date>-<table>-<n>`, n = the
// game's place within its date and table, by gameNumber) → the Firestore game /host/ opens.

/** Seasons recorded on /host/ (Firestore); older ones come from the sheets and cannot be edited on the site. */
export const FIRST_HOSTED_SEASON = 32;

export function parseCardId(id: string): { date: string; table: number; n: number } | null {
  const m = /^g-(\d{4}-\d{2}-\d{2})-(\d+)-(\d+)$/.exec(id);
  return m ? { date: m[1], table: Number(m[2]), n: Number(m[3]) } : null;
}

/** The game behind a card, numbered the way the cards are. */
export function findByCardId<G extends { date: string; table: number; gameNumber: number }>(games: G[], id: string): G | null {
  const c = parseCardId(id);
  if (!c) return null;
  const same = games.filter((g) => g.date === c.date && g.table === c.table).sort((a, b) => a.gameNumber - b.gameNumber);
  return same[c.n - 1] ?? null;
}

/** An admin edits any game; a host the games they hosted (rules also let the author in; /host/ says so if refused). */
export const canEditCard = (me: { host: string | null; admin: boolean }, cardHost: string | undefined, season: number) =>
  season >= FIRST_HOSTED_SEASON && !!me.host && (me.admin || (!!cardHost && cardHost === me.host));

export const editHref = (base: string, season: number, id: string) =>
  `${base}host/?season=${season}&edit=${encodeURIComponent(id)}`;
