// Build-time side of the live pages: the player directory they embed, and the same player link the build renders.
import { loadPlayers } from './data';
import { playerLinkHtml, type Who } from './game-card';
import type { LiveDirectory } from './live-games';
import { nameFor, profileFor } from './profiles/site';

export function liveDirectory(autoLabel: string): LiveDirectory {
  const slugOf: Record<string, string> = {};
  const people: LiveDirectory['people'] = {};
  for (const p of loadPlayers().players) {
    for (const n of [p.name, ...p.aliases]) slugOf[n.trim().toLowerCase()] ??= p.slug;
    const avatar = profileFor(p.slug)?.avatar;
    people[p.slug] = avatar ? [nameFor(p.slug, p.name), avatar] : [nameFor(p.slug, p.name)];
  }
  return { slugOf, people, autoLabel };
}

export const whoBuild: Who = (slug, name) => playerLinkHtml(slug, name, nameFor(slug, name), profileFor(slug)?.avatar);

/** JSON for a <script type="application/json"> block. */
export const jsonScript = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');
