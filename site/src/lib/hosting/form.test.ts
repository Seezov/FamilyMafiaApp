import { describe, expect, it } from 'vitest';
import { canonicalName, docToForm, draftKey, emptyForm, eveningDate, formToDoc, nextGameNumber, nextRole, pickDraft, syncSeatComment, wrapDraft } from './form';

describe('formToDoc', () => {
  it('stores penalties negative whatever sign was typed', () => {
    const f = emptyForm(32, '2026-12-03');
    f.seats[0].penalty = '0.5'; f.seats[1].penalty = '-0.5'; f.seats[2].protocolPenalty = '0.3';
    const d = formToDoc(f);
    expect(d.seats[0].penalty).toBe(-0.5);
    expect(d.seats[1].penalty).toBe(-0.5);
    expect(d.seats[2].protocolPenalty).toBe(-0.3);
  });
  it('blank numbers become 0, comma decimals parse', () => {
    const f = emptyForm(32, '2026-12-03'); f.seats[0].additional = '0,3';
    const d = formToDoc(f);
    expect(d.seats[0].additional).toBe(0.3);
    expect(d.seats[1].additional).toBe(0);
  });
  it('trims names and host; drops empty comments', () => {
    const f = emptyForm(32, '2026-12-03');
    f.host = ' Серпень '; f.seats[0].player = ' Німфа '; f.comments = [{ slot: 1, text: ' ' }, { slot: 2, text: 'ok' }];
    const d = formToDoc(f);
    expect(d.host).toBe('Серпень');
    expect(d.seats[0].player).toBe('Німфа');
    expect(d.comments).toEqual([{ slot: 2, text: 'ok' }]);
  });
  it('round-trips through docToForm (penalties shown positive)', () => {
    const f = emptyForm(32, '2026-12-03'); f.seats[0].penalty = '0.5'; f.result = 'city'; f.gameNumber = 2; f.host = 'X';
    const back = docToForm({ ...formToDoc(f), createdBy: 'u', createdAt: null, updatedBy: 'u', updatedAt: null });
    expect(back.seats[0].penalty).toBe('0.5');
    expect(back.gameNumber).toBe(2);
  });
});

describe('canonicalName', () => {
  const aliases = new Map([['мелок', 'Мелок'], ['мілок', 'Мелок'], ['green', 'Green']]);
  it('a nickname or another case becomes the display name', () => {
    expect(canonicalName('мілок', aliases)).toBe('Мелок');
    expect(canonicalName('  GREEN ', aliases)).toBe('Green');
  });
  it('unknown names are kept (trimmed)', () => expect(canonicalName(' Новий  Гравець ', aliases)).toBe('Новий Гравець'));
});

describe('nextGameNumber', () => {
  const games = [
    { date: '2026-12-03', table: 1 as const, gameNumber: 1 },
    { date: '2026-12-03', table: 1 as const, gameNumber: 2 },
    { date: '2026-12-03', table: 2 as const, gameNumber: 1 },
    { date: '2026-12-10', table: 1 as const, gameNumber: 5 },
  ];
  it('counts per table per date', () => {
    expect(nextGameNumber(games, '2026-12-03', 1)).toBe(3);
    expect(nextGameNumber(games, '2026-12-03', 2)).toBe(2);
    expect(nextGameNumber(games, '2026-12-17', 1)).toBe(1);
  });
});

describe('draftKey', () => {
  it('separates new games from each existing game', () => {
    expect(draftKey(null)).toBe('fm-host-draft:new');
    expect(draftKey('abc')).toBe('fm-host-draft:abc');
    expect(draftKey('abc')).not.toBe(draftKey('def'));
  });
});

describe('player names', () => {
  it('formToDoc collapses inner spaces', () => {
    const f = emptyForm(32, '2026-12-03'); f.seats[0].player = ' Іван   Петров ';
    expect(formToDoc(f).seats[0].player).toBe('Іван Петров');
  });
});

describe('eveningDate', () => {
  it('a game after midnight still belongs to the evening before', () => {
    expect(eveningDate(new Date(2026, 9, 6, 1, 30))).toBe('2026-10-05');
  });
  it('an evening game is that day', () => {
    expect(eveningDate(new Date(2026, 9, 5, 19, 0))).toBe('2026-10-05');
  });
});

describe('drafts', () => {
  const f = emptyForm(32, '2026-10-05');
  it('an edit draft is used only while the server version is the one it started from', () => {
    const raw = wrapDraft(f, 1000);
    expect(pickDraft(raw, 1000, '2026-10-05')).toEqual(f);
    expect(pickDraft(raw, 2000, '2026-10-05')).toBeNull();
  });
  it('a new-game draft from another evening is dropped', () => {
    const raw = wrapDraft(f, null);
    expect(pickDraft(raw, null, '2026-10-05')).toEqual(f);
    expect(pickDraft(raw, null, '2026-10-12')).toBeNull();
  });
  it('garbage or an old-format draft is ignored', () => {
    expect(pickDraft('not json', null, '2026-10-05')).toBeNull();
    expect(pickDraft(JSON.stringify(f), null, '2026-10-05')).toBeNull();
    expect(pickDraft(null, null, '2026-10-05')).toBeNull();
  });
});

describe('nextRole', () => {
  const M = 'Мирний', F = 'Мафія', D = 'Дон', S = 'Шериф';
  it('goes on in order while the role has room', () => {
    expect(nextRole([M, M, M, M, M, M, M, M, M, M], 0)).toBe(F);
  });
  it('skips roles already full on the other seats', () => {
    // two mafia seated: a civilian goes on to Дон; Дон too → Шериф
    expect(nextRole([M, F, F, M, M, M, M, M, M, M], 0)).toBe(D);
    expect(nextRole([M, F, F, D, M, M, M, M, M, M], 0)).toBe(S);
  });
  it('a seat\'s own role does not count against it', () => {
    expect(nextRole([F, F, M, M, M, M, M, M, M, M], 0)).toBe(D);
  });
  it('Мирний is never skipped, even with 6 civilians on the other seats', () => {
    expect(nextRole([S, M, M, M, M, M, M, F, D, S], 0)).toBe(M);
    expect(nextRole([F, M, M, M, M, M, M, F, D, S], 0)).toBe(M); // Дон and Шериф full → straight to Мирний
  });
  it('a complete game still cycles, so roles can be swapped', () => {
    expect(nextRole([S, M, M, M, M, M, M, F, F, D], 0)).toBe(M);
    expect(nextRole([S, M, M, M, M, M, M, F, F, D], 1)).toBe(F);
    expect(nextRole([S, M, M, M, M, M, M, F, F, D], 7)).toBe(M); // Дон, Шериф full → Мирний
    expect(nextRole([S, M, M, M, M, M, M, F, F, D], 9)).toBe(M);
  });
});

describe('syncSeatComment', () => {
  const c = (slot: number, text = '') => ({ slot, text });
  it('adds a row for the seat in seat order', () => {
    expect(syncSeatComment([c(4, 'a')], 1, true)).toEqual([c(1), c(4, 'a')]);
    expect(syncSeatComment([c(1), c(4)], 7, true)).toEqual([c(1), c(4), c(7)]);
    expect(syncSeatComment([c(0, 'гра'), c(6)], 3, true)).toEqual([c(0, 'гра'), c(3), c(6)]);
  });
  it('keeps an existing row', () => {
    expect(syncSeatComment([c(4, 'a')], 4, true)).toEqual([c(4, 'a')]);
  });
  it('drops the seat row when not needed, only if empty', () => {
    expect(syncSeatComment([c(1), c(4, 'a')], 1, false)).toEqual([c(4, 'a')]);
    expect(syncSeatComment([c(4, 'a')], 4, false)).toEqual([c(4, 'a')]);
  });
});
