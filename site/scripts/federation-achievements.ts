// Build step (npm run build): federation tournament podiums/nominations of linked players, from the fetch cache
// (r/*.json, p/fiim-*.json) + live config/federations → data/federation_achievements.json, read by
// /federations/achievements/. Never fails the build: on any error it writes an empty file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { achievements, annualEntries, type Achievement } from '../src/lib/federations/achievements.ts';
import type { FedResults, FedTournament } from '../src/lib/federations/games.ts';
import { FED_DOC_URL, fedDocFromRest, politeGet } from './federations/http.ts';

type Opts = { fetch: typeof fetch; cacheDir: string; dataDir: string; log: (s: string) => void; now: string };

const readJson = <T>(...p: string[]) => JSON.parse(fs.readFileSync(path.join(...p), 'utf8')) as T;
const jsonFiles = (dir: string) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')) : []);

export async function buildFederationAchievements(o: Opts) {
  const out = path.join(o.dataDir, 'federation_achievements.json');
  let items: Achievement[] = [];
  try {
    const doc = fedDocFromRest(JSON.parse(await politeGet(o.fetch, FED_DOC_URL, { delayMs: 0 })));
    const results: FedResults[] = [];
    for (const f of jsonFiles(path.join(o.cacheDir, 'r'))) {
      try {
        results.push(readJson<FedResults>(o.cacheDir, 'r', f));
      } catch (e) {
        o.log(`federation-achievements: WARNING r/${f}: ${(e as Error).message} — skipped`);
      }
    }
    const fiimNicks: Record<string, string> = {};
    for (const f of jsonFiles(path.join(o.cacheDir, 'p'))) {
      const m = f.match(/^fiim-(.+)\.json$/);
      if (m) fiimNicks[m[1]] = readJson<{ nick: string }>(o.cacheDir, 'p', f).nick;
    }
    const slugs = new Map((readJson<{ players: { name: string; slug?: string }[] }>(o.dataDir, 'players.json').players).map((p) => [p.name, p.slug]));
    const slugOf = (name: string) => slugs.get(name);
    // Year-end tournaments: participation, from the games cache (t/; fiim-<id>-u<owner>.json is one player's page).
    const tournaments: { t: FedTournament; owner?: string }[] = [];
    for (const f of jsonFiles(path.join(o.cacheDir, 't'))) {
      try {
        tournaments.push({ t: readJson<FedTournament>(o.cacheDir, 't', f), owner: /-u(\d+)\.json$/.exec(f)?.[1] });
      } catch (e) {
        o.log(`federation-achievements: WARNING t/${f}: ${(e as Error).message} — skipped`);
      }
    }
    items = [...achievements(results, doc, fiimNicks, slugOf, o.now.slice(0, 10)), ...annualEntries(tournaments, doc, slugOf)]
      .sort((a, b) => b.date.localeCompare(a.date));
    o.log(`federation-achievements: ${items.length} achievements from ${results.length} tournaments`);
  } catch (e) {
    o.log(`federation-achievements: WARNING ${(e as Error).message} — building without achievements`);
    items = [];
  }
  fs.writeFileSync(out, JSON.stringify({ generatedAt: o.now, items }));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  await buildFederationAchievements({
    fetch,
    cacheDir: process.env.FED_CACHE_DIR ?? path.resolve('.fedgames'),
    dataDir: process.env.SITE_DATA_DIR ?? path.resolve('data'),
    log: console.log,
    now: new Date().toISOString(),
  });
}
