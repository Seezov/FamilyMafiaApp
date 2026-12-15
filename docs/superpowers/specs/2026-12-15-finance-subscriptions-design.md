# Finance stage 3: subscriptions and the free-evening bank

Approved by the user 15.12.2026 («+»). Replaces the treasurer sheet's «Абонементи» and «Безкоштовні» tabs.

## Why

The treasurer (Луна) keeps subscriptions and banked free evenings in the sheet. She ticks played evenings by hand («+»),
and nothing links them to the evenings on /payments/. On the site today, «Абон.» and «Безкошт.» on an evening row are
plain marks: nobody checks that the player has a subscription or free evenings left. A sold subscription also has to be
typed twice: on the sheet and as a manual «Абонементи» entry in «Рух коштів».

## Goals

- A fourth finance tab «Абонементи» (/payments/subs/): a list of subscriptions and a list of free-evening grants, each
  with add, edit and delete, for finance users only.
- Played evenings are counted from the evenings themselves, not typed.
- Money from a sold subscription reaches «Рух коштів» and P&L by itself.
- The evening table shows, next to a player, what they have left, and warns when a mark is not backed.

## Non-goals

- Players do not see their subscription on «Мої» (it needs read access for players; a later step).
- Nothing is blocked: a warning only. The treasurer decides.
- No import from the sheet: the few live subscriptions and grants are typed in by hand.

## Approaches

- **A (chosen): a separate tab plus hints in the evening table.** Data in two new finance-only collections; counting is
  pure functions over the saved evenings, as stages 2a/2b do.
- B: subscriptions as a section of /payments/. That page is already long; rejected.
- C: keep the sheet's manual «+» per evening. Double entry; rejected.

## Subscription types (the sheet's «Data» tab)

| Тип | Ціна | Вечорів | Днів |
|---|---|---|---|
| Безлімітний | 2000 | 21 | 37 |
| Стандарт | 1850 | 17 | 30 |
| Безлімітний школяр | 1350 | 21 | 37 |
| Стандарт школяр | 1150 | 17 | 30 |
| Винагорода | 0 | 17 | 30 |

Kept in code. Price, evenings and days are copied onto the subscription when it is saved, so a later price change does
not rewrite old sales. They can be edited on the form (a discount, a different count).

## Subscription

Fields: player (roster name), type, bought date, price, evenings, days, method (cash|card), receiver, freeze date
(optional), played before the site (whole number ≥ 0), note.

- End = bought + days. With a freeze date F: resume = F + 7 days, new end = resume + (end − F) days (the sheet's formula).
- Played = played before the site + evenings assigned to it (below).
- Left = evenings − played. Valid = left > 0 and today ≤ end.

## Free-evening grant

Fields: player, count, reason, given date, valid until (date). Used = evenings assigned to it; left = count − used;
valid = left > 0 and today ≤ until. Old balances are entered as a grant whose count is what is left.

## Assigning evenings

Only saved evenings count. Per player, in date order:

- An evening whose row has «Абон.» goes to the player's subscription that covers that date (bought ≤ date ≤ end, and not
  inside a freeze week [F, F+7)), has evenings left, and was bought earliest. None → the evening is «not backed».
- An evening whose «Безкошт.» reason is exactly «з банку» goes to the player's grant with given ≤ date ≤ until and
  something left, the one that expires first. None → «not backed».

## Evening table on /payments/

- Next to the player's name: «абонемент: лишилось N» when the player has a valid subscription, «банк: N» when they have
  free evenings left (the total over valid grants).
- A «З банку» button in the row when the bank has something left: it fills «Безкошт.» with «з банку». Saving is still
  the usual «Зберегти».
- A warning line per not-backed mark: «⚠ Скай: абонемент не знайдено (немає дійсного на цю дату)» /
  «⚠ Скай: у банку немає вечорів на цю дату».

## Money

- «Рух коштів»: each subscription with price > 0, bought on or after the start date, is an automatic income row on the
  bought date, its method, category «Абонементи», note = player and type. Like evening rows, it is not editable there.
- P&L: an «Абонементи» income row by the month bought, right after «Ігрові вечори» and «Погашення боргів».
- «Абонементи» leaves the manual income categories so a sale is not counted twice. Old manual entries in that category
  still show and still count.

## Storage and access

- `subscriptions/{id}`: player, type, bought, price, evenings, days, method, receiver, freeze ('' or a date), before,
  note, created*, updated*.
- `freeGrants/{id}`: player, count, reason, given, until, created*, updated*.
- Both finance-only (read, create, update, delete), with the same shape checks and stamp rules as `cashEntries`. The
  rules must be published before the code ships.

## Left to the builder

Page layout (valid on top, expired under a fold), form wording, styling in finance.css.
