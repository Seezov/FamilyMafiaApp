// Federation tournament podiums and nominations of linked roster players (/federations/achievements/).
import { nickVariants, normNick, type Fed, type FedDoc } from './core.ts';
import type { FedPerson, FedResults } from './games.ts';

export interface Achievement {
  fed: Fed; date: string; tournament: string; tournamentId: string; player: string; slug?: string;
  kind: 'personal' | 'team' | 'nomination'; place?: number; title?: string; team?: string;
}

export function achievements(
  results: FedResults[], doc: FedDoc, fiimNicks: Record<string, string>, slugOf: (player: string) => string | undefined,
  today: string,
): Achievement[] {
  const out: Achievement[] = [];
  for (const r of results) {
    // A tournament that is still running (or has no date) has only a partial standing.
    if (!r.date || r.date >= today) continue;
    // Only rated tournaments, and of a series only its final. Files fetched before the flags existed count.
    if (r.rated === false || r.stage) continue;
    // fiim pages mix languages, so a nick is only a fallback for a person without an id.
    const owner = (p: FedPerson): string | undefined => Object.keys(doc.links).find((player) => {
      const ids = doc.links[player]?.[r.fed] ?? [];
      if (p.id) return ids.includes(p.id);
      if (r.fed !== 'fiim') return false;
      const keys = new Set(nickVariants(p.nick).map(normNick));
      return ids.some((id) => fiimNicks[id] && nickVariants(fiimNicks[id]).some((v) => keys.has(normNick(v))));
    });
    const add = (p: FedPerson, a: Pick<Achievement, 'kind' | 'place' | 'title' | 'team'>) => {
      const player = owner(p);
      if (!player) return;
      const row = { fed: r.fed, date: r.date, tournament: r.name, tournamentId: r.tournamentId, player, slug: slugOf(player), ...a };
      const key = (x: Achievement) => `${x.player}|${x.kind}|${x.place ?? ''}|${x.title ?? ''}|${x.team ?? ''}`;
      if (!out.some((x) => x.fed === r.fed && x.tournamentId === r.tournamentId && key(x) === key(row))) out.push(row);
    };
    for (const p of r.personal) add(p, { kind: 'personal', place: p.place });
    for (const t of r.teams) for (const m of t.members) add(m, { kind: 'team', place: t.place, team: t.name });
    for (const n of r.nominations) add(n, { kind: 'nomination', title: n.title });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
