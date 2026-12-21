// Federation tournament podiums and nominations of linked roster players (/federations/achievements/).
import { normNick, type Fed, type FedDoc } from './core.ts';
import type { FedPerson, FedResults } from './games.ts';

export interface Achievement {
  fed: Fed; date: string; tournament: string; tournamentId: string; player: string; slug?: string;
  kind: 'personal' | 'team' | 'nomination'; place?: number; title?: string; team?: string;
}

export function achievements(
  results: FedResults[], doc: FedDoc, fiimNicks: Record<string, string>, slugOf: (player: string) => string | undefined,
): Achievement[] {
  const out: Achievement[] = [];
  for (const r of results) {
    // fiim pages mix languages, so a nick is only a fallback for a person without an id.
    const owner = (p: FedPerson): string | undefined => Object.keys(doc.links).find((player) => {
      const ids = doc.links[player]?.[r.fed] ?? [];
      if (p.id) return ids.includes(p.id);
      return r.fed === 'fiim' && ids.some((id) => fiimNicks[id] && normNick(fiimNicks[id]) === normNick(p.nick));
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
