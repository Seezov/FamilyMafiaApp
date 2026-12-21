import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildFederationAchievements } from './federation-achievements.ts';

const doc = JSON.stringify({
  fields: { links: { mapValue: { fields: { Braun: { mapValue: { fields: { eg: { arrayValue: { values: [{ stringValue: '10' }] } } } } } } } } },
});

describe('buildFederationAchievements', () => {
  it('skips an unreadable cache file with a warning and builds from the rest', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fedach-'));
    const cacheDir = path.join(dir, 'cache');
    fs.mkdirSync(path.join(cacheDir, 'r'), { recursive: true });
    fs.writeFileSync(path.join(cacheDir, 'r', 'bad.json'), '{broken');
    fs.writeFileSync(path.join(cacheDir, 'r', 'eg-1.json'), JSON.stringify({
      fed: 'eg', tournamentId: '1', name: 'Cup', date: '2026-05-01', personal: [{ id: '10', nick: 'x', place: 1 }], teams: [], nominations: [],
    }));
    fs.writeFileSync(path.join(dir, 'players.json'), JSON.stringify({ players: [{ name: 'Braun', slug: 'braun' }] }));
    const lines: string[] = [];
    await buildFederationAchievements({
      fetch: (async () => new Response(doc)) as typeof fetch, cacheDir, dataDir: dir, log: (s) => lines.push(s), now: '2026-06-01T03:00:00Z',
    });
    const out = JSON.parse(fs.readFileSync(path.join(dir, 'federation_achievements.json'), 'utf8'));
    expect(out.items).toHaveLength(1);
    expect(lines.join('\n')).toMatch(/WARNING r\/bad\.json/);
  });
});
