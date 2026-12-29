import { normalizeName, parseNumber } from './form';
import { ADDITIONAL_HINT, isAllowedSeatAdditional } from './additional';
import type { FormState } from './types';

/** What an empty seat is saved as: a newcomer or guest. The export treats it as an empty seat (no rating row). Same constant in Dart: kGuestPlayerName. */
export const GUEST = 'Гість';
export const isGuest = (name: string) => normalizeName(name).toLowerCase() === GUEST.toLowerCase();

/**
 * `aliases`: lower-cased name or nickname → the player's display name, so a player
 * entered once by name and once by nickname is caught as a duplicate.
 */
/** Club limits on a game's Доп (host points only). */
export const MAX_ADDITIONAL_SUM = 3.6;
export const MAX_ADDITIONAL_PLAYERS = 7;

export function validate(f: FormState, aliases: Map<string, string> = new Map()) {
  const errors: string[] = [];
  const warnings: string[] = [];
  const fields = new Set<string>();
  /** Seats (1-based) without a name: they do not block saving; the host confirms them, then they become «Гість». */
  const emptySeats: number[] = [];
  const fail = (msg: string, ...names: string[]) => {
    if (!errors.includes(msg)) errors.push(msg);
    names.forEach((n) => fields.add(n));
  };

  if (f.season === null || !Number.isInteger(f.season)) fail('Вкажіть сезон', 'season');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) fail('Вкажіть дату', 'date');
  if (f.gameNumber === null || f.gameNumber < 1) fail('Вкажіть номер гри', 'gameNumber');
  if (!f.host.trim()) fail('Оберіть ведучого', 'host');
  if (f.result === null) fail('Оберіть переможця', 'result');

  const seen = new Map<string, number>();
  f.seats.forEach((s, i) => {
    const name = normalizeName(s.player);
    if (!name) { emptySeats.push(i + 1); return; }
    if (isGuest(name)) return; // several guests in one game are fine
    const key = (aliases.get(name.toLowerCase()) ?? name).toLowerCase();
    if (seen.has(key)) fail(`Гравець «${normalizeName(f.seats[seen.get(key)!].player)}» записаний двічі`, `seat-${i + 1}-player`);
    else seen.set(key, i);
  });

  f.seats.forEach((s, i) => {
    const raw = s.additional.trim().replace(',', '.');
    const n = raw ? Number(raw) : 0;
    if (!Number.isFinite(n) || !isAllowedSeatAdditional(n)) fail(`Доп: лише ${ADDITIONAL_HINT}`, `seat-${i + 1}-additional`);
  });

  const count = (r: string) => f.seats.filter((s) => s.role === r).length;
  if (count('Мирний') !== 6 || count('Мафія') !== 2 || count('Дон') !== 1 || count('Шериф') !== 1) {
    fail('Ролі мають бути 6 мирних, 2 мафії, 1 дон, 1 шериф', 'roles');
  }

  const isSlot = (n: number) => Number.isInteger(n) && n >= 1 && n <= 10;
  const slots = f.protocol.map((p) => p.slot);
  if (f.protocol.some((p) => !isSlot(p.slot) || (p.version !== null && !isSlot(p.version)) || (p.color && !isSlot(p.color.slot)))
      || new Set(slots).size !== slots.length) {
    fail('Протокол: невірний номер вбитого', 'protocol');
  }
  // 0 = a comment about the whole game; otherwise the seat it is about.
  if (f.comments.some((c) => c.text.trim() && c.slot !== 0 && !isSlot(c.slot))) fail('Коментар: номер гравця має бути від 1 до 10', 'comments');
  if (f.supportFive.length > 5 || f.supportFive.some((x) => !isSlot(Math.abs(x)))) fail('Опорна 5: невірні номери', 'supportFive');
  if (f.supportFive.length && !f.firstKilled) fail('Вкажіть ПУ: опорна 5 уже введена', 'firstKilled');

  // Club limits on the host's Доп (ОП and protocol points are not part of them):
  // at most 3.6 in total, given to at most 7 players.
  const withAdd = f.seats.map((s, i) => ({ i, v: parseNumber(s.additional) })).filter((x) => x.v !== 0);
  const addSum = Math.round(withAdd.reduce((a, x) => a + x.v, 0) * 100) / 100;
  if (addSum > MAX_ADDITIONAL_SUM + 1e-9) {
    fail(`Сума Доп не може бути більшою за ${MAX_ADDITIONAL_SUM} (зараз ${addSum})`, ...withAdd.map((x) => `seat-${x.i + 1}-additional`));
  }
  if (withAdd.length > MAX_ADDITIONAL_PLAYERS) {
    fail(`Доп можуть отримати не більше ${MAX_ADDITIONAL_PLAYERS} гравців (зараз ${withAdd.length})`, ...withAdd.map((x) => `seat-${x.i + 1}-additional`));
  }

  // The host explains every Доп and штраф in a comment about that seat (ОП and protocol points are automatic).
  const unexplained = f.seats.map((s, i) => ({ i, add: parseNumber(s.additional), pen: parseNumber(s.penalty) }))
    .filter((x) => (x.add !== 0 || x.pen !== 0) && !f.comments.some((c) => c.slot === x.i + 1 && c.text.trim()));
  if (unexplained.length) {
    fail(`Додайте коментар до гравця з Доп чи штрафом: №${unexplained.map((x) => x.i + 1).join(', №')}`, 'comments',
      ...unexplained.flatMap((x) => [...(x.add ? [`seat-${x.i + 1}-additional`] : []), ...(x.pen ? [`seat-${x.i + 1}-penalty`] : [])]));
  }

  return { errors, warnings, fields, emptySeats };
}
