# Finance stage 2a: «Рух коштів» (Cash-Flow + Cash Balance) — design

Follows `2026-12-12-finance-evenings-design.md` (stage 1: evenings, debts, «Мої борги»). P&L (stage 2b) and
subscriptions/free evenings (stage 3) are later.

## Why
The treasurer (Луна) keeps the club's money in the Google Sheet «Family bank_2026», tab «Cash-Flow»: a journal of
income and expense rows plus a balance block (cash / card / bank accounts / jars) and a check that the card balance equals
the sum of the bank accounts. Stage 1 moved the evenings and debts to `/payments/`; she asked (2026-12-15) for the
Cash-Flow part next, so she can stop keeping the sheet:

- **Витрати** — every club expense, split by payment method (card or cash).
- **Cash Balance** — opening balance (entered by hand as of 01.12.2026) + evening income + subscriptions + other income
  (corporate events, sub-rent…) − expenses, shown for cash and for card.
- **Банки** — amounts per bank account / jar, typed by hand, as on the sheet.

She also could not find how to record an old debt and its repayment (2026-12-15): both exist on `/payments/` but are
hidden (settings textarea; click on a player's name). This stage makes the repayment visible and gives it a method, because
repayments are income the balance must include.

## Decisions taken with the owner
- **Separate page** `/payments/cash/`, with a switch «Вечори | Рух коштів» at the top of both pages (approach B below).
- **All cash counts as Луна's.** One cash balance for the club, not per holder (the sheet has columns Рауль, Остин,
  Сирник, Braun, Серпень, Луна; she said everyone hands the cash to her anyway). No «who paid / who took» on entries and
  no transfers between people. The existing `receiver` on evening marks stays as is and is ignored by the balance.
- **Bank commission** is entered by Луна as an expense with the category «Комісія банку», as she does now. Evening card
  income is counted at its face value (150, not 149.25).
- Evening income is **not typed again**: it comes from the saved evenings on `/payments/`.
- **Organizer pay is a manual expense.** Луна pays organizers separately at the end of the month (currently paused while
  the club's finances settle), so she enters it as an expense «Оплата оргу»; the page does **not** subtract the computed
  `orgPay` automatically. Judge pay likewise («Оплата суддям FMC»).
- **One start date.** The cash journal starts at the evenings ledger's `payments/config.fromDate` (Луна enters debts as of
  01.12.2026, so this is 2026-12-01); no separate cash start date, so no evening can fall between two dates.

## Approaches considered
- **A. A section at the bottom of `/payments/`.** One page, one sign-in. Rejected: the page already holds evenings,
  debtors and settings; with P&L next it becomes too long to use.
- **B. A separate page `/payments/cash/` with a tab switch (chosen).** Same sign-in, same `finance` flag and rules
  helpers; a short page that matches the sheet's tab she is used to; P&L becomes a third tab later. Cost: one more page.
- **C. Type evening income as journal rows, as in the sheet.** Rejected: doubles the work and drifts from the evenings.

## Goals
1. A journal of manual entries: income, expense, and a cash↔card transfer; each with date, amount, method, category,
   comment. Add, edit and delete them.
2. Automatic income rows: per saved evening (cash and card sums) and per old-debt repayment (with its method), from
   the cash start date on.
3. A balance block: cash, card, total; manual bank/jar amounts; the check «card − sum of card accounts».
4. Old debts: a visible «Оплата» button and a «+ Борг» button per player; repayments get a method (cash / card).

## Non-goals
- P&L by month (stage 2b) — but entries keep a category and a date so P&L can be built from them.
- Subscriptions and banked free evenings as their own feature (stage 3). Until then subscriptions are a manual income
  entry with the category «Абонементи».
- Cash per person, transfers between people, receipts/attachments, importing the sheet's 2026 history.
- Telegram bot.

## Anti-goals
- A balance that silently disagrees with the evenings: every evening and repayment that moves money must appear in the
  balance exactly once.
- Losing an entry to a typo with no way to fix it.

## Data
**`payments/cash`** (one doc, finance read/write):
`{opening: {cash: number, card: number}, accounts: [{name, amount, inCard: boolean}], updatedAt, updatedBy,
updatedByEmail}`.
- The start date is `payments/config.fromDate` (set on `/payments/`); while it is empty the cash page shows only a note
  asking to set it there. The balance counts everything dated on or after it.
- `opening` = money on hand at the start of that date, typed by Луна.
- `accounts` = her «Банк» list and jars: Приватбанк, Монобанк, Рахунок ФОП, «Банка для річного», «Банка для призових за
  сезон», «Банка "На щось"», «Банка "Family mafia club"», «Готівка валюта (EUR)». `inCard: true` means the account is
  part of the card balance (the sheet's check sums Приватбанк + Монобанк + Рахунок ФОП). Amounts are typed by hand, no
  history. *(My call: the sheet's total mixes jars inconsistently — H10 adds two jars and ФОП but not the other two jars.
  The page shows «Готівка + Карта» as the club total and lists the accounts that are not in the card separately, with
  their own sum, instead of copying that formula.)*

**`cashEntries/{autoId}`** (finance read/write):
`{date, kind: 'income' | 'expense' | 'transfer', amount > 0, method: 'cash' | 'card', category, note, createdAt,
createdBy, createdByEmail, updatedAt, updatedBy, updatedByEmail}`.
- `transfer`: `method` is the source; the amount moves to the other method (cash deposited onto the card, or cash
  withdrawn). `category` is «Переміщення». Total balance unchanged.
- Categories are fixed lists in code (`site/src/lib/cash/categories.ts`), copied from the sheet's «Data» tab:
  - Income: Внутрішні події FMC, Турніри EG, Подарункові сертифікати, Підвішений вечір, Корпоративи, Суборенда,
    Інші доходи, **Абонементи** (new; until stage 3). «Ігрові вечори» is not offered (automatic rows).
  - Expense: Оренда, Прибирання, Реклама, Інтернет, Придбання основних засобів, Прикраси до свят, Комісія банку, Вода,
    Оплата суддям FMC, Витрати на турніри EG, Оплата суддям турніри EG, Призові на турнірах EG, Витрати на внутрішні події
    FMC, Річний внесок EG, Майстер класи, Інші витрати, Банка "Річний турнір", Оплата оргу, Призові за сезони в клубі,
    Благодійність, Банка "Призові за сезон".
  - The rules check only that `category` is a non-empty string ≤ 60, so a later list change needs no rules publish.

**`paymentRecords`** (old-debt repayments, stage 1) gain an optional `method: 'cash' | 'card'`. The repayment form
requires it from now on. Records without a method (made before this change) are listed on the cash page under «Без
способу оплати» and are **not** counted in the balance until Луна edits them; editing a record = setting its method only
(rules: update allowed only for `method`, finance only).

**Old debt per player:** a «+ Борг» form writes the player's opening balance (`payments/config.opening[player]`) —
the same field the settings textarea fills, so there is still one source of truth. It shows the current value and saves
the new one (not an increment).

## Balance
For dates ≥ `payments/config.fromDate` (Kyiv dates, strings compared):
- `cash = opening.cash + Σ evening cash + Σ repayments(cash) + Σ income(cash) − Σ expense(cash) − Σ transfer(from cash)
  + Σ transfer(from card)`, and symmetrically for `card`.
- Evening sums = the `cash` and `card` columns of each **saved** evening (`paymentDays`) as `buildLedger` settles them
  (subscription/free rows add 0). Unsaved evenings add nothing; the page lists how many evenings since `fromDate` are not
  saved yet.
- *(My call; Луна did not answer whether card payments ever go to an organizer's personal card.)* Every evening's card
  sum counts as club card money. If a player paid by card to someone else, Луна records a «Переміщення» or corrects it
  when the money reaches her; the page does not use the mark's `receiver`.
- Organizer and judge pay: manual expenses only (see Decisions).
- Check: `card − Σ accounts.inCard`, shown as «Перевірка» with 0 in green, anything else highlighted.
- Pure functions in `site/src/lib/cash/cash.ts` (`buildCash({config, entries, days, records, cfg}) → {balance, rows,
  warnings}`), unit-tested like `payments.ts`.

## Page `/payments/cash/`
Same access block as `/payments/` (Google sign-in, `finance` flag; others see «немає доступу»).
```
Фінанси   [Вечори] [Рух коштів]
┌ Залишок ─────────────────────────────────────────┐
│ Готівка 27 550   Карта 6 413.66   Разом 33 963.66 │
│ Банки: Монобанк 2 295.66 · ФОП 4 118 · … Перевірка 0 ✓ │
│ Банки поза картою: Банка «На щось» 13 645 · …    │
│ Не збережено вечорів: 2                          │
└──────────────────────────────────────────────────┘
[+ Дохід] [+ Витрата] [Переміщення]   Місяць: [Грудень 2026 ▾]
Дата  | Сума | Готівка/Карта | Стаття | Коментар | (Ред. Вид.)
05.12 | +8 523 | Готівка | Ігрові вечори (авто) | 12 гравців |
05.12 | −8 000 | Готівка | Оренда | грудень | ✎ ✕
…
Налаштування: залишок на початок (готівка, карта) на дату початку з /payments/, банки (назва, сума, ☐ входить у карту)
```
- Journal: newest first, filtered by month (default current Kyiv month), automatic rows marked «авто» and not editable
  (they link to the evening / player on `/payments/`). Month footer: income, expense per method.
- Entry form: date (default today, Kyiv), amount, method, category (list by kind), comment ≤ 200.

## `/payments/` changes
- Tab switch at the top.
- «Боржники»: each row gets an «Оплата» button (opens the existing repayment form, now with a required «Готівка / Карта»)
  and a «+ Борг» button (sets the opening balance). The player name stays a link that opens the details.
- The «show only debtors» checkbox keeps working; «+ Борг» for a player not in the list goes through a small form with a
  roster name field above the table.

## Rules (`firestore.rules`)
- `payments/cash`: read / create / update if `isFinance()`, keys checked (`opening` map of numbers, `accounts` list ≤ 30, stamp). No delete.
- `cashEntries/{id}`: read / create / update / delete if `isFinance()`; shape checked (kind, method enums, amount
  number 0 < x ≤ 1 000 000, date string, category/note sizes, stamp; create stamp = `createdBy == auth.uid`).
- `paymentRecords`: `method` added to the allowed keys (optional), `update` allowed for finance when only `method` (+ stamp)
  changes.
- Tests in `firebase/rules-test/rules.test.ts`. **Publish the rules before pushing the code**, pasting the whole file from
  an up-to-date master (lesson of 2026-12-14, when an old rules text dropped the finance rules).

## «Мої борги»
Repayments with a method show it («готівка 300»); the snapshot's `records` gain an optional `method`. Nothing else changes
for players.

## Left to the builder
- Exact layout/CSS (reuse `fin-*` styles), navigation component for the tab switch.
- Whether automatic evening rows show one row per evening with both methods or one row per method.
- Loading: cash page reads `payments/config`, `paymentDays`, `paymentRecords`, `cashEntries`, `payments/cash`, games and
  roster (same reads as `/payments/` plus two collections); no extra Firestore indexes.
