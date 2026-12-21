import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseEgResults, parseFiimProfileNick, parseFiimResults, parseImafiaResults, parseMafgameResults } from './results-parse.ts';

const fx = (f: string) => fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'results', f), 'utf8');

describe('emotion.games results', () => {
  const r = parseEgResults(JSON.parse(fx('eg-json-info-716.json')));
  it('reads name and last day', () => {
    expect(r).toMatchObject({ fed: 'eg', tournamentId: '716', name: 'Пара Лева 2026', date: '2026-10-11', rated: true, stage: false });
    const info = JSON.parse(fx('eg-json-info-716.json'));
    expect(parseEgResults({ ...info, info: { ...info.info, rank: 0, type_id: 2 } })).toMatchObject({ rated: false, stage: true });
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
    // 1760 is a «Серія» stage of a Gold series: rated by its parent's level.
    expect(single).toMatchObject({ fed: 'imafia', tournamentId: '1760', date: '2026-09-26', rated: true, stage: true });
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
  it('takes the personal podium from «Фінал» of a single tournament, and no teams (Star Wars Cup 2025)', () => {
    const r = parseImafiaResults(fx('imafia-final-889.html'), '889');
    expect(r.personal.map((p) => [p.place, p.nick])).toEqual([[1, 'Leklerk'], [2, 'StoneCold Steve Austin 3:16'], [3, 'Neitron']]);
    expect(r.teams).toEqual([]);
  });
  it('takes only the first listed player of a nomination (ties)', () => {
    // 1760 sheriff: Бетховен 1.2 first; unk and Кубик tie at 0.8 behind him.
    expect(single.nominations.filter((n) => n.title === 'Кращий шериф')).toEqual([{ id: '2935', nick: 'Бетховен', title: 'Кращий шериф' }]);
  });
  it('reads a team tournament', () => {
    expect(team).toMatchObject({ date: '2026-11-29', rated: true, stage: false });
    expect(parseImafiaResults(fx('imafia-team-1398.html').replace(/<img[^>]*levels\/level_[^>]*>/g, ''), '1398').rated).toBe(false);
    expect(team.teams.map((t) => t.place)).toEqual([1, 2, 3]);
    expect(team.teams[0]).toEqual({ place: 1, name: 'Менуети', members: [{ id: '2905', nick: 'Ramino' }, { id: '1571', nick: 'Kaplan' }] });
    expect(team.teams[1].members.map((m) => m.id)).toContain('1445');
    expect(team.personal[0]).toEqual({ place: 1, id: '1445', nick: 'Leo' });
  });
});

describe('fiim results', () => {
  const solo = parseFiimResults(fx('fiim-tournament-1479.html'), '1479');
  const team = parseFiimResults(fx('fiim-tournament-1555-team.html'), '1555');
  it('does not map a team tournament\'s per-team numbers to people (Velvet cup 2021: Belial 2nd, not Луна)', () => {
    const r = parseFiimResults(fx('fiim-tournament-1391-team.html'), '1391');
    expect(r.personal.map((p) => [p.place, p.id, p.nick])).toEqual([[1, '7692', 'Владюня'], [2, '8872', 'Belial'], [3, expect.any(String), 'Ronnie']]);
  });

  it('strips pair codes like «23A» (Dual Berettas 2022)', () => {
    const r = parseFiimResults(fx('fiim-tournament-2150-pairs.html'), '2150');
    expect(r.personal[0]).toMatchObject({ place: 1, nick: 'Fate' });
  });

  it('reads the podium of older pages («Результаты турнира», «Итоговый рейтинг» with codes, not reg numbers)', () => {
    const r1305 = parseFiimResults(fx('fiim-tournament-1305.html'), '1305');
    expect(r1305.personal[0]).toEqual({ id: '7489', nick: 'Малина', place: 1 });
    // The stats block names her by her profile nick; the build matches that against the stored profile nick.
    expect(r1305.nominations).toContainEqual({ nick: 'Malina', title: 'MVP' });
    const r647 = parseFiimResults(fx('fiim-tournament-647.html'), '647');
    expect(r647.personal.map((p) => [p.place, p.nick])).toEqual([[1, 'Malina'], [2, 'Хохол'], [3, 'Миф']]);
    expect(r647.personal[0].id).toBeUndefined(); // «23» is a code: mapping it to reg 23 would credit someone else
  });
  it('reads a single tournament', () => {
    expect(solo).toMatchObject({ fed: 'fiim', tournamentId: '1479', name: 'Кубок Долины Роз 2021', date: '2021-08-08', teams: [], rated: true, stage: false });
    expect(team.rated).toBe(false); // 0 stars
    expect(solo.personal.map((p) => [p.place, p.nick])).toEqual([[1, 'Скиталец'], [2, 'Павлин'], [3, expect.any(String)]]);
  });
  it('reads nomination winners in the language the page serves', () => {
    expect(solo.nominations).toContainEqual({ nick: 'Блукач', title: 'MVP' });
    expect(solo.nominations).toContainEqual({ nick: 'Марі', title: 'Кращий чорний' });
    expect(solo.nominations.map((n) => n.title)).toEqual(['MVP', 'Кращий червоний', 'Кращий чорний', 'Найвбиваніший']);
  });
  it('reads a team tournament with members from the players pane', () => {
    expect(team.date).toBe('2021-06-20');
    expect(team.teams.map((t) => t.place)).toEqual([1, 2, 3]);
    expect(team.teams[0].name).toBe('Проверка стульев');
    expect(team.teams[0].members.map((m) => m.nick)).toEqual(['Феномен', 'Воробушек']);
    for (const t of team.teams) expect(t.members.length).toBeGreaterThanOrEqual(1);
    expect(team.personal).toHaveLength(3);
  });
  it('gives people their fiim id from the players pane', () => {
    expect(solo.personal.map((p) => p.id)).toEqual(['6925', '4415', '2185']);
    // 1555 is a team tournament: pane numbers are list positions ([22] Freedom is «20.» there).
    expect(team.personal.map((p) => p.id)).toEqual(['3755', '12890', '134']);
    expect(team.teams[0].members.map((m) => m.id)).toEqual(['3755', '7881']);
  });
  it('resolves nominations by nick when the spelling matches, else leaves them id-less', () => {
    expect(team.nominations).toContainEqual({ id: '3755', nick: 'Феномен', title: 'MVP' });
    expect(team.nominations).toContainEqual({ id: '4146', nick: 'Игрок #9', title: 'Кращий чорний' });
    expect(solo.nominations).toContainEqual({ nick: 'Блукач', title: 'MVP' });
  });
  it('reads the nick of a profile', () => {
    expect(parseFiimProfileNick(fx('../games/fiim-user-14478.html'))).toBe('Луиза');
  });
});

describe('mafgame results', () => {
  const solo = parseMafgameResults(fx('mafgame-results-842.html'), '842');
  const team = parseMafgameResults(fx('mafgame-results-672.html'), '672');
  it('reads nomination winners by user id', () => {
    expect(solo).toMatchObject({ fed: 'mafgame', tournamentId: '842', name: 'Arena Moldova Cup 5/20 Chişinău', date: '2026-06-06', teams: [], rated: true, stage: true });
    expect(team).toMatchObject({ rated: true, stage: false });
    expect(solo.nominations).toContainEqual({ id: '1601', nick: 'Freeman', title: 'MVP' });
    expect(solo.nominations).toContainEqual({ id: '3041', nick: 'Тян', title: 'Кращий чорний' });
    expect(solo.nominations.map((n) => n.title)).toEqual(
      ['MVP', 'Кращий червоний', 'Кращий чорний', 'Кращий шериф', 'Кращий дон', 'Найвбиваніший']);
  });
  it('reads the personal podium from the rating rows', () => {
    expect(solo.personal.map((p) => p.place)).toEqual([1, 2, 3]);
    expect(solo.personal.every((p) => /^\d+$/.test(p.id!))).toBe(true);
  });
  it('reads the team podium with member ids', () => {
    expect(team.date).toBe('2026-05-17');
    expect(team.teams.map((t) => t.place)).toEqual([1, 2, 3]);
    expect(team.teams[0].name).not.toBe('');
    expect(team.teams[0].members.length).toBeGreaterThanOrEqual(2);
    expect(team.teams[0].members.every((m) => /^\d+$/.test(m.id!))).toBe(true);
    expect(team.personal).toHaveLength(3);
  });
});

describe('unfinished tournaments', () => {
  it('gives empty podiums without throwing', () => {
    const eg = parseEgResults({ info: { id: 1, name: 'X', start_date: '2026-01-01', time_duration: 1, team_size: 2 }, participants: [] });
    expect(eg).toMatchObject({ personal: [], teams: [], nominations: [] });
    expect(parseImafiaResults('<html></html>', '1')).toMatchObject({ personal: [], teams: [], nominations: [] });
    const fiim = '<h1>Информация о турнире - X</h1> Дата начала</div><div><span class="small_content"><i class="fa fa-calendar"></i> 2026-01-01</span> Длительность (дней)</div><div><span class="small_content">1</span>';
    expect(parseFiimResults(fiim, '1')).toMatchObject({ personal: [], teams: [], nominations: [] });
  });
  it('gives no mafgame podium while stats are null, even with rows', () => {
    const page = JSON.parse(/data-page="([^"]*)"/.exec(fx('mafgame-results-842.html'))![1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
    page.props.tournament.stats = null;
    const r = parseMafgameResults(`<div data-page="${JSON.stringify(page).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"></div>`, '842');
    expect(r).toMatchObject({ personal: [], teams: [], nominations: [] });
  });
  it('does not throw on a page without props', () => {
    expect(parseMafgameResults('<div data-page="{&quot;props&quot;:{}}"></div>', '1')).toMatchObject({ personal: [], teams: [], nominations: [] });
    expect(parseMafgameResults('<html></html>', '1')).toMatchObject({ personal: [], teams: [], nominations: [] });
  });
  it('gives an empty mafgame podium while stats are null', () => {
    const page = { props: { tournament: { id: 5, name: 'X', start_date: '2026-01-01', days: 1, stats: null }, rating: { results: [], team_results: [], teams: [] }, players: [] } };
    const html = `<div id="app" data-page="${JSON.stringify(page).replace(/"/g, '&quot;')}"></div>`;
    expect(parseMafgameResults(html, '5')).toMatchObject({ personal: [], teams: [], nominations: [] });
  });
  it('does not fall back to qualification when the final table is empty', () => {
    const final = /<h3>Финальные игры<\/h3>[\s\S]*?<\/table>/.exec(fx('fiim-tournament-1479.html'))![0];
    const emptied = fx('fiim-tournament-1479.html').replace(final, '<h3>Финальные игры</h3><table></table>');
    expect(parseFiimResults(emptied, '1479').personal).toEqual([]);
  });
  it('reads teams of a pairs tournament that says team_size 0 (Dual Berrettas 2024)', () => {
    const j = JSON.parse(fx('eg-json-info-716.json'));
    j.info.team_size = 0;
    expect(parseEgResults(j).teams).toHaveLength(3);
  });

  it('ignores team fields of a solo tournament', () => {
    const j = JSON.parse(fx('eg-json-info-716.json'));
    j.info.team_size = 1;
    expect(parseEgResults(j).teams).toEqual([]);
  });
});
