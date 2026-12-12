# Finance, stage 1: evening payments + «Мої борги» (/payments/ rework) — design

Supersedes the pricing and payment parts of `2026-10-27-payments-design.md`.

## Why
The club's treasurer keeps a Google Sheet «Family bank_2026» (sheet «Оплати»): one block per game evening, filled by
hand from the rating sheet — who played, how much each owes, how they paid, who took the cash. Players keep messaging
her to ask whether they owe anything. She did not know `/payments/` existed. Goal: the evening blocks build themselves
from the games recorded on `/host/`, she (and the other organizers) only tick payments, and every player sees their own
evenings and debt in their profile — so nobody has to ask her.

## Stages (owner, 2026-12-12)
1. **This doc:** evening payment blocks, finance access for organizers, «Мої борги» on `/account/`.
2. Later: club finances — Cash-Flow (income/expense entries by category, balances per person/bank jar) and P&L per month.
3. Later: subscriptions (абонементи) and banked free evenings (аркуш «Безкоштовні»).

## Goals / non-goals / anti-goals
- Goal: her evening block on the site, matching her sheet's rules exactly (below), so totals agree with the sheet.
- Goal: a player signed in on `/account/` sees each evening: date, due, paid (cash/card), «безкоштовно»/«абонемент», unpaid,
  plus their total debt.
- Non-goal: importing history. Only each player's current debt moves over as an opening balance (owner chose this).
- Non-goal: stage 2/3 features; Telegram bot.
- Anti-goal: anyone seeing another player's debt or status (Військовий, Переселенець…) except finance users.
- Anti-goal: a player seeing an evening before the treasurer had the night to mark it — profiles show an evening only from
  the **next calendar day (Kyiv)** after its date (owner, 2026-12-12). Unpaid on that day is real debt.

## Her rules (read from the sheet's formulas)
**Due** for a player on an evening, first match wins:
1. Evening type «Марафон» → the evening's marathon price, for everyone including organizers.
2. Played exactly 1 game that evening → `single` (50).
3. Price of the player's **status**: Повна = weekday price (see below), С/Ш 100, Переселенець 50, Організатор 0, С/Ш_new 0, Військовий 0.
   Unknown/no status → Повна.
Exception to the sheet (owner, 2026-12-12): **Saturday costs 200** for «Повна» — the «Повна» price comes from the
existing per-weekday table in settings (Sat 200, others 150 by default; editable); other status prices do not depend on the day. Per-player extras that change **due**: «своя сума» (wins over everything) and
«російською ×2» (applied last, also on marathons). *(Builder's call)* Other special types the site knows (series, minicap,
bigcap, tournament) behave like a marathon when their price is set (everyone pays it, before the 1-game rule); unset →
ordinary rules. Her sheet only ever uses «Звичайний» and «Марафон».

**Paying:** per player per evening: `cash` amount, `card` amount, or a flag `subscription` («Абонемент») or `free` reason
(«Безкоштовно»). «Безкоштовно» **keeps the due** (it is counted in the free column and later in P&L as lost income), it only
zeroes income and unpaid. There is one `free` field: the old site extras «безкоштовно: причина» and «привів новачка» become
`free` with that reason (migration of existing `paymentDays` marks; `newbie` is dropped). Unpaid = due − cash − card, unless subscription or free → 0. Overpaying → unpaid shows negative (credit).
**Receiver** («Відповідальний»): who took the money; default = the evening's organizer.
**Income** (sheet column «Дохід») = due unless subscription/free.

**Organizer pay:** each evening has one organizer (a finance user). Pay = `orgPerPlayer` (20) × players with >1 game +
`orgPerPlayer`/2 × players with 1 game; players whose status is Організатор are not counted.

**Judge hint:** a host (games' `host` field) who hosted all games of the evening or all but one gets a hint
«суддя N з M ігор — безкоштовний вечір?» with a one-click «Безкоштовно: суддя». Not automatic (the sheet only flags it).

**Frozen on save** *(builder's call, matches the sheet where past rows never move)*: saving an evening stores each player's
`status` and computed `due` in the day doc; later status/price changes only affect unsaved evenings. A «Перерахувати» button
on the block re-applies current rules on purpose.

**Organizers are roster players** (her list: Сирник, Рауль, Остин, Braun, Луна, Серпень). `hosts.name` and games' `host`
resolve to roster names through `nameResolver` (nicknames), like seats do.

**Debt** = opening balance + Σ unpaid over evenings on/after `fromDate` − Σ `paymentRecords` (paying off old debt
outside an evening; the existing collection stays for that).

## Approaches (how players see their debt)
- **A — snapshot written by the finance page (chosen).** `/payments/` recomputes and writes one private doc per player;
  the profile reads only its own doc. Simple, one place for price rules.
- B — profile computes live from public games + public prices + a private per-player doc. Instant, but the rules live in two
  places and statuses/prices leak structure; rejected.
- Nightly GitHub job writing the snapshots (needs a write service account) — deferred; owner chose the simple variant.

## Data (Firestore)
- `payments/config` (existing doc, fields reshaped):
  `prices: {weekday: {'1'..'7'} (price of «Повна»), statuses: {name → price}, single, events: {type → price}, marathon? (default price of a marathon evening)}`,
  `orgPerPlayer`, `statuses: {player → status}` (replaces `students`), `opening: {player → amount}`, `fromDate: 'YYYY-MM-DD'`
  (replaces `startSeason`), `telegram` (kept). Status names are an editable list (the six above seeded).
- `paymentDays/{date}`: `eventType`, `eventPrice?` (marathon price for this evening, overrides config), `organizer`,
  `marks: {player → {cash?, card?, subscription?, free?, receiver?, russian?, amount?, status?, due?}}` + stamp
(`status`/`due` written on save, see «Frozen on save»).
- `paymentRecords/{id}`: unchanged.
- **New** `playerDebts/{playerKey}` (playerKey as in `profiles`): `{player, debt, opening, evenings: [{date, eventType,
  games, due, cash, card, subscription, free, unpaid, notes}], records: [{date, amount, note}], updatedAt}`.
  Written only by the finance page; read by finance users and by the uid whose approved claim has this `playerKey`.
- `hosts/{email}.finance == true` marks a finance user (set by admins in the console, like `admin`). Organizer and receiver
  pickers list finance users' names (`hosts.name`). Admins are **not** implicitly finance users — the owner adds the flag. The old `payments/config.organizers` list (players
who paid 0) converts to status «Організатор» on first load; the field is then reused for the organizer picker's names.
  (Builder: hosts are only readable by their own email today; the picker needs a list → store the names in
  `payments/config.organizers` maintained on the page, or add a rule letting finance users read hosts. Pick the simpler.)

## Rules
`isFinance()` = isHost() && hosts doc `finance == true`. Replace `isAdmin()` with `isFinance()` on `payments/config`,
`paymentDays`, `paymentRecords`. `playerDebts/{key}`: read if `isFinance()` or (approvedPlayer() && claim.playerKey == key);
write if `isFinance()` with a shape check. Rules tests in `firebase/rules-test/rules.test.ts`. Publish from the console
(memory: owner authorized publishing rules for this site).

## Snapshot refresh (approach A, owner's choice)
Whenever a finance user loads `/payments/` and after every save (day, config, record), the page recomputes the ledger and
writes each player's `playerDebts` doc **only if it changed** (compare a stable JSON). Players whose debt doc exists but who
no longer appear (e.g. opening cleared, no evenings) get an empty doc, not a delete. The snapshot includes every evening (saved or not); the
profile hides evenings dated today or later (Kyiv time). So an evening appears the day after, provided a finance user opened
`/payments/` at least once after its games were saved — the owner chose this simple variant over a nightly GitHub job with a
write-capable service account (possible later).

## UI
**Look (owner, 2026-12-12): match the rest of the site.** Today `/payments/` carries its own one-off `:global` styles (grey
small buttons, bordered inputs, plain lists). Replace them with what the other pages use:
- `site/src/styles/forms.css` (`.box`, `.btn`, `.btn.primary` red, `.btn.sm`, messages) as on `/host/` and `/account/`;
  drop the page's private `.btn`/`.list`/`.pay`/`.config` copies.
- Headline numbers as `Kpi` tiles (`components/Kpi.astro` look: 4px top border, Oswald value; `tone="city"` for debt):
  «Борг клубу» (sum of debts), «Не сплачено за місяць», «Готівка на руках» per receiver.
- Tables in the `DataTable` look (header weight/size, `--line` row rules, tabular numbers, right-aligned money);
  unpaid in `--city`, paid in `--good`, zero/empty muted «–».
- Evening type as a coloured tag using the tournament tokens (`--t-marathon`, `--t-minicap`, `--t-bigcap`,
  `--t-tournament`); evening status «розрахований» green / «борги N» red.
- `pagehead` + `display` headings like other pages; light and dark themes via the existing CSS variables only.
- «Мої борги» on `/account/` uses the same tile + table look inside a `.box`.

**/payments/** (title «Фінанси», menu item visible to finance users):
- Evening list newest first; each evening a block like her sheet: header (date, type + marathon price, organizer picker,
  players >1 / =1 game, organizer pay, status «розрахований» / «борги N»), table: player, games, status, due, cash, card,
  абонемент ☐, безкоштовно (reason), unpaid, receiver; footer totals per column and cash per receiver. Judge hints above it.
  Inputs save per evening (one «Зберегти» per block, like today). Phone-usable (horizontal scroll is fine).
- «Боржники»: as today (debt, opening, charged, paid), plus «Оплата старого боргу» (paymentRecords).
- Settings: status prices, single, marathon default, orgPerPlayer, player statuses (player → status), `fromDate`,
  «Сальдо на початок»: a textarea where she pastes two columns from her «Борги» sheet (Гравець⇥Сума); names resolve through
  the roster with nicknames; unknown names are listed for her to fix before save.
**/account/** (approved player): a «Мої борги» panel — total debt big, then rows date · due · paid how · unpaid; opening
balance as a first row «Борг до <fromDate>»; payments off old debt listed. Hidden if no `playerDebts` doc.

## Code
Keep the split: pure rules in `site/src/lib/payments/payments.ts` (rewrite `chargeFor` to the rules above, add
`orgPay`, `judgeHints`, snapshot builder), `store.ts`, `render.ts`, `site/src/scripts/payments.ts`, page astro; profile panel
in `site/src/scripts/account.ts` + a small render module. Unit tests: the rules above with the sheet's 30.04.2026 block as a
fixture (current sheet state; row = player, games, status, payment): Залізний 4 Повна free · Серпень 2 Організатор – ·
Ростішка 1 С/Ш card 50 · Seezov 3 Повна free · Фрау 4 Повна card 150 · Хоттабич 4 Повна card 150 · Німфа 4 Повна card 150 ·
Kulav 4 Повна card 150 · Шпак 4 С/Ш_new – · Скай 3 Повна card 150 · Флекс 3 Повна free · Єнотик 2 С/Ш_new – ·
Don`Tright 3 Повна card 150; receiver Луна for all. Totals: due 1400, income 950, card 950, free 450, unpaid 0; players
>1 game 11, =1 game 1, org pay 230. Add a variant with Скай card 100 → unpaid 50. Update
`CLAUDE.md` («Attendance & debts») and the checklist memory.

## Cutover
Owner sets `fromDate` (first evening tracked on the site), pastes opening balances from «Борги» column «До сплати» as of
the evening before, sets statuses for students/military/etc. Existing `paymentDays` marks (newbie/russian/free/amount) keep
working; old `students` list converts to status С/Ш on first load.

## Left to the builder
Exact layout/CSS; how organizer names are listed (see Data); stable-JSON diff for snapshots; migration code for old config.
