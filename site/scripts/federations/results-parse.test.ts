import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseEgResults, parseImafiaResults } from './results-parse.ts';

const fx = (f: string) => fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'results', f), 'utf8');

describe('emotion.games results', () => {
  const r = parseEgResults(JSON.parse(fx('eg-json-info-716.json')));
  it('reads name and last day', () => {
    expect(r).toMatchObject({ fed: 'eg', tournamentId: '716', name: 'Пара Лева 2026', date: '2026-10-11' });
  });
  it('reads the personal podium', () => {
    expect(r.personal.map((p) => [p.place, p.id])).toEqual([[1, '43'], [2, '1370'], [3, '81']]);
    expect(r.personal[0].nick).toBe('Аль Капоне');
  });
  it('reads the team podium with members', () => {
    expect(r.teams.map((t) => t.place)).toEqual([1, 2, 3]);
    expect(r.teams[0].name).toBe('Кузьків Рейв');
    expect(r.teams[0].members.map((m) => m.id)).toContain('43');
  });
  it('reads nomination winners', () => {
    expect(r.nominations).toContainEqual({ id: '25', nick: 'Шредер', title: 'MVP' });
    expect(r.nominations.map((n) => n.title).sort()).toEqual(['Краща мафія', 'Кращий вбитий', 'Кращий червоний', 'MVP'].sort());
  });
});

describe('imafia results', () => {
  const single = parseImafiaResults(fx('imafia-tournament-1760.html'), '1760');
  const team = parseImafiaResults(fx('imafia-team-1398.html'), '1398');
  it('reads a single tournament', () => {
    expect(single).toMatchObject({ fed: 'imafia', tournamentId: '1760', date: '2026-09-26' });
    expect(single.name).not.toBe('');
    expect(single.teams).toEqual([]);
    expect(single.personal[0]).toEqual({ place: 1, id: '5057', nick: 'Аглая' });
    expect(single.personal).toHaveLength(3);
    expect(single.nominations).toContainEqual({ id: '1896', nick: 'Sakura', title: 'MVP' });
    expect(single.nominations.map((n) => n.title)).toEqual([
      'MVP', 'Кращий мирний', 'Кращий шериф', 'Краща мафія', 'Кращий дон',
      'Кращий гравець команди Місто', 'Кращий гравець команди Мафія', 'Найвбиваніший гравець',
    ]);
  });
  it('takes only the first listed player of a nomination (ties)', () => {
    // 1760 sheriff: Бетховен 1.2 first; unk and Кубик tie at 0.8 behind him.
    expect(single.nominations.filter((n) => n.title === 'Кращий шериф')).toEqual([{ id: '2935', nick: 'Бетховен', title: 'Кращий шериф' }]);
  });
  it('reads a team tournament', () => {
    expect(team.date).toBe('2026-11-29');
    expect(team.teams.map((t) => t.place)).toEqual([1, 2, 3]);
    expect(team.teams[0]).toEqual({ place: 1, name: 'Менуети', members: [{ id: '2905', nick: 'Ramino' }, { id: '1571', nick: 'Kaplan' }] });
    expect(team.teams[1].members.map((m) => m.id)).toContain('1445');
    expect(team.personal[0]).toEqual({ place: 1, id: '1445', nick: 'Leo' });
  });
});

describe('unfinished tournaments', () => {
  it('gives empty podiums without throwing', () => {
    const eg = parseEgResults({ info: { id: 1, name: 'X', start_date: '2026-01-01', time_duration: 1, team_size: 2 }, participants: [] });
    expect(eg).toMatchObject({ personal: [], teams: [], nominations: [] });
    expect(parseImafiaResults('<html></html>', '1')).toMatchObject({ personal: [], teams: [], nominations: [] });
  });
  it('ignores team fields of a solo tournament', () => {
    const j = JSON.parse(fx('eg-json-info-716.json'));
    j.info.team_size = 1;
    expect(parseEgResults(j).teams).toEqual([]);
  });
});
