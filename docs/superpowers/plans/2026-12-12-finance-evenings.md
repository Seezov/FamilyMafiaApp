# Finance stage 1 (evening payments + «Мої борги») Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rework `/payments/` into the treasurer's per-evening payment blocks (her sheet's rules), give it to finance users, and show each player their own evenings and debt on `/account/`.

**Architecture:** Pure rules in `site/src/lib/payments/payments.ts` (due, payment math, organizer pay, judge hints, ledger, snapshots, opening-balance parser); Firebase I/O in `store.ts`; HTML in `render.ts`; page wiring in `site/src/scripts/payments.ts`. The finance page writes one private `playerDebts/{playerKey}` snapshot per player; `/account/` reads only the signed-in player's snapshot and hides evenings dated today or later (Kyiv).

**Tech Stack:** Astro static site, TypeScript, Firebase JS SDK (Auth + Firestore), Vitest, Firestore rules tests (`firebase/rules-test/`, emulator).

**Spec:** `docs/superpowers/specs/2026-12-12-finance-evenings-design.md`

## Global Constraints
- Work on `master`; never push to `feature/flutter_migration`. Pushing master deploys — push only when the user says so.
- Site tests: `cd site && npm test` (Vitest) and `npm run check` (astro check, 0 errors). Rules tests: `cd firebase/rules-test && npm test` with `JAVA_HOME="/c/Program Files/Android/AndroidStudio/jbr"` and its `bin` on `PATH`.
- UI copy is Ukrainian. Money shows as integers with «₴» only in headline tiles; tables show bare numbers, empty/zero as muted «–».
- Status prices default: `Повна` = weekday price, `С/Ш` 100, `Переселенець` 50, `Організатор` 0, `С/Ш_new` 0, `Військовий` 0. Weekday defaults `{1:150,2:150,3:150,4:150,5:150,6:200,7:150}`. `single` 50. `orgPerPlayer` 20.
- Due order (first wins): `amount` (своя сума) → frozen `due` → special evening with a price (`eventPrice` ?? `prices.events[type]`) → 1 game = `single` → status price. Then ×2 if `russian` (not on `amount`, not on frozen `due`).
- Unpaid = due − cash − card, except `subscription` or `free` → 0. Income = due unless subscription/free → 0.
- Organizer pay = `orgPerPlayer` × players with >1 game + `orgPerPlayer`/2 × players with 1 game, players with status `Організатор` excluded.
- Debt = opening + Σ unpaid (evenings with date ≥ `fromDate`; empty `fromDate` = all) − Σ `paymentRecords`.
- Look: reuse `site/src/styles/forms.css` (`.box`, `.btn`, `.btn.primary`, `.btn.sm`), the `Kpi` tile look, `DataTable` table look, `--t-*` tokens for evening types; only existing CSS variables (light + dark).

## Review Focus
- A player who appears in games under a nickname (seat «Фраучка» → roster «Фрау») must land on one ledger row and one `playerDebts` doc — test in Task 2 via `nameResolver`.
- Overpayment (card 200 on due 150) must show unpaid −50 and lower the debt, not be clamped — test in Task 1.
- An evening saved before a status change keeps its old due; an unsaved one follows the new status — test in Task 2.
- A player whose debt went to zero and has no evenings left must get an emptied snapshot, not a stale one — test in Task 2 (`snapshotWrites`).
- Opening-balance paste with Windows line ends, «1 250,50» style numbers and unknown names — test in Task 2 (`parseOpening`).

---

### Task 1: Due, payment and organizer-pay rules

**Files:**
- Modify: `site/src/lib/payments/payments.ts` (types, `DEFAULT_CONFIG`, `chargeFor`, `toConfig`; add `settle`, `orgPay`, `judgeHints`)
- Test: `site/src/lib/payments/payments.test.ts` (replace the `chargeFor` block)

**Interfaces:**
- Produces:
  - `DEFAULT_STATUSES: Record<string, number>`; `FULL = 'Повна'`, `ORGANIZER = 'Організатор'`.
  - `interface Prices { weekday: Record<string, number>; statuses: Record<string, number>; single: number; events: Partial<Record<EventType, number>> }`
  - `interface PaymentsConfig { prices: Prices; orgPerPlayer: number; statuses: Record<string, string>; organizers: string[]; opening: Record<string, number>; fromDate: string; telegram: Record<string, string> }`
  - `interface Mark { cash?: number; card?: number; subscription?: boolean; free?: string; receiver?: string; russian?: boolean; amount?: number; status?: string; due?: number }`
  - `interface DayDoc { date: string; eventType: EventType | 'none' | null; eventPrice?: number; organizer?: string; marks: Record<string, Mark> }`
  - `interface Charge { amount: number; status: string; notes: string[]; warning?: string }`
  - `chargeFor(o: { date: string; games: number; player: string; cfg: PaymentsConfig; eventType: EventType | null; eventPrice?: number; mark?: Mark }): Charge`
  - `interface Settlement { due: number; cash: number; card: number; subscription: boolean; free?: string; unpaid: number; income: number }`
  - `settle(due: number, mark?: Mark): Settlement`
  - `orgPay(rows: { games: number; status: string }[], perPlayer: number): { multi: number; single: number; amount: number }`
  - `judgeHints(games: { host: string }[], players: string[]): { host: string; hosted: number; total: number }[]` — hosts who hosted `total` or `total − 1` games of the evening (total ≥ 2); `players` unused unless the host also sat (still listed).
  - `toConfig(d)` reads the new shape; **legacy doc** (no `statuses` key): `students` → status `С/Ш`, old `organizers` → status `Організатор` and kept as `organizers` (picker names), `startSeason` ignored, `fromDate` `''`, weekday prices from the doc.

- [ ] **Step 1: Write the failing tests** (`describe('chargeFor')`, `describe('settle')`, `describe('orgPay')`, `describe('judgeHints')`, `describe('toConfig legacy')`)

```ts
const cfg: PaymentsConfig = { ...DEFAULT_CONFIG, statuses: { Студ: 'С/Ш', Орг: 'Організатор', Пер: 'Переселенець', Нов: 'С/Ш_new', Вій: 'Військовий' },
  prices: { ...DEFAULT_CONFIG.prices, events: { marathon: 300 } } };
// TUE '2026-12-01', SAT '2026-12-05', SUN '2026-12-06'
expect(charge({}).amount).toBe(150); expect(charge({ date: SAT }).amount).toBe(200); expect(charge({ date: SUN }).amount).toBe(150);
expect(charge({ player: 'Студ', date: SAT })).toMatchObject({ amount: 100, status: 'С/Ш' });
expect(charge({ player: 'Пер' }).amount).toBe(50);
for (const p of ['Орг', 'Нов', 'Вій']) expect(charge({ player: p }).amount).toBe(0);
expect(charge({ player: 'Нов', games: 1 }).amount).toBe(50);            // 1 game beats status, as in the sheet
expect(charge({ eventType: 'marathon', player: 'Орг', games: 1 }).amount).toBe(300);
expect(charge({ eventType: 'marathon', eventPrice: 400 }).amount).toBe(400);
expect(charge({ eventType: 'series' })).toMatchObject({ amount: 150, warning: expect.stringMatching(/Серія/) });
expect(charge({ mark: { russian: true } }).amount).toBe(300);
expect(charge({ mark: { amount: 75, russian: true } }).amount).toBe(75);
expect(charge({ mark: { due: 120, status: 'С/Ш' } })).toMatchObject({ amount: 120, status: 'С/Ш' }); // frozen
expect(settle(150, { card: 100 })).toEqual({ due: 150, cash: 0, card: 100, subscription: false, unpaid: 50, income: 150 });
expect(settle(150, { card: 200 }).unpaid).toBe(-50);
expect(settle(150, { free: 'суддя' })).toMatchObject({ unpaid: 0, income: 0, free: 'суддя' });
expect(settle(150, { subscription: true })).toMatchObject({ unpaid: 0, income: 0 });
expect(orgPay([...Array(11)].map(() => ({ games: 3, status: 'Повна' })).concat([{ games: 1, status: 'С/Ш' }, { games: 2, status: 'Організатор' }]), 20))
  .toEqual({ multi: 11, single: 1, amount: 230 });
expect(judgeHints([{ host: 'Луна' }, { host: 'Луна' }, { host: 'Луна' }, { host: 'Braun' }], [])).toEqual([{ host: 'Луна', hosted: 3, total: 4 }]);
const legacy = toConfig({ prices: { weekday: { 6: 200, 7: 200 }, student: 100, single: 50, events: {} }, students: ['A'], organizers: ['B'], telegram: {}, startSeason: 32 });
expect(legacy.statuses).toEqual({ A: 'С/Ш', B: 'Організатор' }); expect(legacy.organizers).toEqual(['B']); expect(legacy.fromDate).toBe('');
```

- [ ] **Step 2: Run** `cd site && npx vitest run src/lib/payments/payments.test.ts` — Expected: FAIL (missing exports / wrong amounts).
- [ ] **Step 3: Implement** the types and functions above in `payments.ts`. Remove `newbie` from `Mark`; `chargeFor` no longer zeroes `free` (that is `settle`'s job). `Charge.notes`: `['Марафон']`-style event label, `'1 гра'`, the status name when not `Повна`, `'російською ×2'`, `'сума вручну'`, `'зафіксовано'` for frozen.
- [ ] **Step 4: Run** the same command — Expected: PASS. (`buildLedger` tests may fail until Task 2; mark them `it.skip` only if they block, and un-skip in Task 2.)
- [ ] **Step 5: Commit** `feat(payments): sheet pricing rules — statuses, settle, organizer pay, judge hints`

### Task 2: Ledger, snapshots, opening balances

**Files:**
- Modify: `site/src/lib/payments/payments.ts` (`PlayedGame`, `buildLedger`, add `toSnapshot`, `snapshotWrites`, `visibleEvenings`, `kyivToday`, `parseOpening`)
- Test: `site/src/lib/payments/payments.test.ts`, fixture `site/src/lib/payments/fixtures/2026-04-30.ts`

**Interfaces:**
- Consumes: Task 1 types, `chargeFor`, `settle`, `orgPay`, `judgeHints`; `playerKey` from `site/src/lib/profiles/core.ts`.
- Produces:
  - `interface PlayedGame { season: number; date: string; host: string; players: string[] }` (names already resolved)
  - `interface Row { player: string; games: number; charge: Charge; pay: Settlement; receiver: string; mark?: Mark }`
  - `interface DayView { date: string; eventType: EventType | null; auto: EventType | null; override: DayDoc['eventType']; eventPrice?: number; organizer: string; saved: boolean; rows: Row[]; totals: { due: number; income: number; cash: number; card: number; subscription: number; free: number; unpaid: number }; cashByReceiver: Record<string, number>; org: ReturnType<typeof orgPay>; hints: ReturnType<typeof judgeHints> }`
    (`subscription`/`free` totals are sums of due on those rows, like the sheet.)
  - `interface Evening { date: string; eventType: EventType | null; games: number; due: number; cash: number; card: number; subscription: boolean; free?: string; unpaid: number; notes: string[] }`
  - `interface PlayerLedger { player: string; opening: number; unpaid: number; paid: number; debt: number; evenings: Evening[]; records: PaymentRecord[] }`
  - `buildLedger(input: { games: PlayedGame[]; cfg: PaymentsConfig; days: DayDoc[]; records: PaymentRecord[]; auto: Map<string, EventType> }): { players: PlayerLedger[]; days: DayView[] }` — players sorted by debt desc then name (uk); days newest first; receiver default = day organizer; players with only an opening balance or only records are included.
  - `interface DebtSnapshot { player: string; debt: number; opening: number; evenings: Evening[]; records: { date: string; amount: number; note: string }[] }`
  - `toSnapshot(l: PlayerLedger): DebtSnapshot` (evenings newest first)
  - `snapshotWrites(ledger: PlayerLedger[], existing: Map<string, string>): Map<string, DebtSnapshot>` — key = `playerKey(player)`; `existing` maps key → `stableJson(snapshot)` of what Firestore holds; returns only changed docs, plus an empty snapshot (`debt 0, opening 0, evenings [], records []`) for keys in `existing` that are no longer in the ledger.
  - `stableJson(v: unknown): string` (sorted keys)
  - `kyivToday(now?: Date): string` (`YYYY-MM-DD` in `Europe/Kyiv`)
  - `visibleEvenings(s: DebtSnapshot, today: string): Evening[]` — `date < today`
  - `parseOpening(text: string, resolve: (raw: string) => string, roster: Set<string>): { balances: Record<string, number>; unknown: string[] }` — lines `name<TAB or 2+ spaces>amount`; spaces/NBSP inside numbers removed, `,` → `.`; zero amounts dropped; names not in `roster` after `resolve` go to `unknown`.

- [ ] **Step 1: Write the fixture** `fixtures/2026-04-30.ts` exporting `games: PlayedGame[]` (four games on `2026-04-30`, host `Луна`) whose per-player game counts give: Залізний 4, Серпень 2, Ростішка 1, Seezov 3, Фрау 4, Хоттабич 4, Німфа 4, Kulav 4, Шпак 4, Скай 3, Флекс 3, Єнотик 2, Don`Tright 3; `cfg` with statuses Серпень `Організатор`, Ростішка `С/Ш`, Шпак and Єнотик `С/Ш_new`; `day: DayDoc` with organizer `Серпень`, marks: Залізний/Seezov/Флекс `free: 'суддя'`, Ростішка `card 50`, Фрау/Хоттабич/Німфа/Kulav/Скай/Don`Tright `card 150`, receiver `Луна` for all.
- [ ] **Step 2: Write the failing tests**

```ts
const { days, players } = buildLedger({ games, cfg, days: [day], records: [], auto: new Map() });
expect(days[0].totals).toEqual({ due: 1400, income: 950, cash: 0, card: 950, subscription: 0, free: 450, unpaid: 0 });
expect(days[0].org).toEqual({ multi: 11, single: 1, amount: 230 });
// variant: Скай card 100 → unpaid 50, Скай debt 50
// opening: cfg.opening { Braun: 2200 } + record Braun 200 → Braun debt 2000, evenings []
// frozen: day mark Ростішка { due: 100, status: 'С/Ш', card: 50 } keeps due 100 even if games say 1; unsaved day follows status changes
// fromDate '2026-05-01' → the 30.04 evening is ignored
// nickname: nameResolver([{ name: 'Фрау', nicknames: ['Фраучка'] }])('фраучка') === 'Фрау' → one ledger row
expect(snapshotWrites(players, new Map([[playerKey('Пішов'), '{}']])).get(playerKey('Пішов'))).toEqual({ player: 'Пішов', debt: 0, opening: 0, evenings: [], records: [] });
expect(snapshotWrites(players, new Map(players.map((p) => [playerKey(p.player), stableJson(toSnapshot(p))]))).size).toBe(0);
expect(kyivToday(new Date('2026-04-30T22:30:00Z'))).toBe('2026-05-01');
expect(visibleEvenings(snap, '2026-04-30')).toEqual([]); expect(visibleEvenings(snap, '2026-05-01')).toHaveLength(1);
expect(parseOpening('Braun\t2 200,50\r\nХтось\t100\nФраучка  300\nA\t0', resolve, new Set(['Braun', 'Фрау', 'A'])))
  .toEqual({ balances: { Braun: 2200.5, Фрау: 300 }, unknown: ['Хтось'] });
```

- [ ] **Step 3: Run** `cd site && npx vitest run src/lib/payments` — Expected: FAIL.
- [ ] **Step 4: Implement** the interfaces above. Delete the old `buildLedger` tests that assert the 10-27 rules.
- [ ] **Step 5: Run** — Expected: PASS.
- [ ] **Step 6: Commit** `feat(payments): ledger with opening balances, frozen days, player snapshots`

### Task 3: Firestore rules — finance users and `playerDebts`

**Files:**
- Modify: `firestore.rules` (payments block, new `playerDebts`)
- Test: `firebase/rules-test/rules.test.ts` (`describe('payments')`, new `describe('playerDebts')`; seed a `FIN` host `{ name: 'Луна', admin: false, finance: true }` and an approved player with a claim for `playerKey` `'braun'`)

**Interfaces:**
- Produces: `isFinance()`; collections `payments/config` (keys `prices, orgPerPlayer, statuses, organizers, opening, fromDate, telegram` + stamp; `statuses`, `opening`, `telegram` maps; `organizers` list ≤ 100; `fromDate` `''` or `YYYY-MM-DD`), `paymentDays/{date}` (keys `eventType, eventPrice, organizer, marks` + stamp), `paymentRecords` (unchanged shape, finance instead of admin), `playerDebts/{key}` (keys `player, debt, opening, evenings, records` + stamp; `evenings` list ≤ 500, `records` list ≤ 500).

- [ ] **Step 1: Write the failing tests**: FIN reads/writes config, days, records, playerDebts; ADMIN without `finance` is denied all four; HOST denied; the approved player reads `playerDebts/braun` but not `playerDebts/other` and cannot write it; a pending claim cannot read; unauthenticated denied; config with an unknown key, a day with an unknown key, a playerDebts doc with an unknown key or wrong stamp all fail.
- [ ] **Step 2: Run** `cd firebase/rules-test && npm test` — Expected: FAIL in payments/playerDebts.
- [ ] **Step 3: Implement** the rules. `playerDebts` read: `isFinance() || (approvedPlayer() && get(/databases/$(database)/documents/claims/$(request.auth.uid)).data.playerKey == key)`; write: `isFinance()` + shape + `adminStamp`; delete: false.
- [ ] **Step 4: Run** — Expected: all rules tests PASS.
- [ ] **Step 5: Commit** `feat(rules): finance users own payments; players read their own playerDebts`

### Task 4: Store — load, save with frozen dues, write snapshots, finance flag

**Files:**
- Modify: `site/src/lib/payments/store.ts`, `site/src/lib/club/store.ts` (`ClubAdmin.finance: boolean`, read `hosts.finance === true`), `site/src/lib/admin-flag.ts` (`FINANCE_FLAG = 'fm-finance'`, `rememberFinance(v: boolean)`, called from `onClubUser` exactly where `rememberAdmin` is)
- Test: `site/src/lib/payments/payments.test.ts` (`dayToDoc`)

**Interfaces:**
- Consumes: Task 1–2 types/functions.
- Produces:
  - `loadPayments(): Promise<PaymentsData>`; `PaymentsData = { cfg; games: PlayedGame[]; days: DayDoc[]; records; auto; roster: string[]; resolve: (raw: string) => string; existing: Map<string, string> }` — games from `games` where `season >= 32`, `host` resolved like seats; `existing` = `stableJson` of every `playerDebts` doc without stamp fields. Legacy day marks: `newbie: true` → `free: 'привів новачка'`; `free: ''` → `free: 'безкоштовно'`.
  - `dayToDoc(view: DayView, edits: Record<string, Mark>, head: { eventType; eventPrice?; organizer }): DayDoc` (pure, in `payments.ts`) — writes each row's `status` and `due` from `view.rows[i].charge` (frozen on save); a «Перерахувати» save passes `edits` with `status`/`due` removed so current rules apply, then freezes the result.
  - `saveDay(d: DayDoc, u: ClubAdmin)`, `saveConfig(cfg, u)`, `addRecord`, `deleteRecord` (as today).
  - `writeSnapshots(writes: Map<string, DebtSnapshot>, u: ClubAdmin): Promise<number>` — `writeBatch` chunks of 400, `setDoc` with stamp; returns count.
  - `explainError` text: «Немає доступу: сторінка лише для фінансистів (позначка finance у hosts)…».

- [ ] **Step 1: Write the failing test** for `dayToDoc` (frozen `status`/`due` per row; recompute drops them before freezing).
- [ ] **Step 2: Run** `cd site && npx vitest run src/lib/payments` — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS; `npm run check` — 0 errors.
- [ ] **Step 5: Commit** `feat(payments): store — frozen day saves, snapshot writes, finance flag`

### Task 5: `/payments/` page («Фінанси») in the site style

**Files:**
- Modify: `site/src/pages/payments/index.astro` (title «Фінанси»; import `../../styles/forms.css`; delete the page's private `:global` button/list/pay/config CSS), `site/src/lib/payments/render.ts`, `site/src/scripts/payments.ts`, `site/src/layouts/Base.astro` (a «Фінанси» link with class `finance-only`, shown when `localStorage['fm-finance'] === '1'`, same mechanism as `.admin-only`)
- Test: `site/src/lib/payments/render.test.ts`

**Interfaces:**
- Consumes: `buildLedger`, `DayView`, `PlayerLedger`, `dayToDoc`, `snapshotWrites`, `parseOpening`, store functions.
- Produces (render.ts, all return escaped HTML strings):
  - `kpis(l: ReturnType<typeof buildLedger>, month: string): string` — tiles «Борг клубу» (Σ positive debts, `t-city`), «Не сплачено за <місяць>», «Готівка на руках» (per receiver, current month).
  - `dayBlock(d: DayView, o: { open: boolean; organizers: string[]; statuses: string[] }): string` — header: date, type tag (`--t-*`), marathon price input when special, organizer `<select>`, «11 + 1 гравців», «оргу 230», status «розрахований» (`--good`) / «борги N» (`--city`); judge hints with a «Безкоштовно: суддя» button (`data-act="judge-free"`); table columns Гравець · Ігор · Статус · До сплати · Готівка · Карта · Абон. · Безкошт. · Не спл. · Прийняв (inputs when open); footer totals + cash per receiver; buttons «Зберегти», «Перерахувати».
  - `debtTable(players: PlayerLedger[], o: { onlyDebtors: boolean; open: string | null; paying: string | null; today: string }): string` — Гравець · Борг · Сальдо · Не сплачено · Сплачено старого боргу; row detail = evenings + records + «Оплата старого боргу» form.
  - `configForm(cfg: PaymentsConfig, roster: string[]): string` — weekday prices for «Повна», status prices, `single`, event prices, `orgPerPlayer`, organizers (one per line), player → status (one `name<TAB>status` per line), `fromDate`, «Сальдо на початок» textarea (paste from «Борги»), Telegram handles.
- Script: after every successful load and save, `writeSnapshots(snapshotWrites(ledger.players, data.existing))` then refresh `existing`; status line shows «оновлено профілів: N». Opening save shows `parseOpening(...).unknown` as an error list and does not save while it is non-empty.

- [ ] **Step 1: Write failing render tests**: `dayBlock` for the 30.04 fixture contains `>1400<`, `>950<`, `оргу 230`, `розрахований`; the Скай-100 variant contains `борги 1` and a `neg` cell `50`; user text is escaped (`<b>` player name → `&lt;b&gt;`); `kpis` shows «Борг клубу».
- [ ] **Step 2: Run** `cd site && npx vitest run src/lib/payments/render.test.ts` — FAIL. **Step 3: Implement** render + script + page. **Step 4: Run** `npm test` and `npm run check` — PASS / 0 errors.
- [ ] **Step 5: Verify in the browser**: `npm run dev`, open `/payments/` signed in as a finance user (needs Task 3 rules published or the emulator); check light and dark themes, a phone-width window (table scrolls horizontally), saving a block, judge-free button, opening paste with an unknown name.
- [ ] **Step 6: Commit** `feat(payments): «Фінанси» page — evening blocks, KPIs, site styling`

### Task 6: «Мої борги» on `/account/`

**Files:**
- Modify: `site/src/pages/account/index.astro` (a hidden `.box` `#my-debts` under the settings), `site/src/scripts/account.ts`
- Create: `site/src/lib/payments/mine.ts` (`loadMyDebts(key: string): Promise<DebtSnapshot | null>`, `myDebtsHtml(s: DebtSnapshot, today: string): string`)
- Test: `site/src/lib/payments/mine.test.ts`

**Interfaces:**
- Consumes: `DebtSnapshot`, `visibleEvenings`, `kyivToday`; `claim.playerKey` in `account.ts`.
- Produces: panel = Kpi-style tile «Мій борг» (`t-city` when > 0, «Боргів немає» when ≤ 0), then a table Дата · Вечір · До сплати · Сплачено (готівка/карта/«абонемент»/«безкоштовно: причина») · Не сплачено; first row «Борг до <fromDate>» when `opening ≠ 0` (fromDate is not in the snapshot — show «Борг на початок» instead); records as «Оплата боргу <date>». Hidden when no doc.

- [ ] **Step 1: Write failing tests**: an evening dated today is not shown, yesterday is; debt 0 → «Боргів немає»; opening row appears; free reason is escaped.
- [ ] **Step 2: Run** `cd site && npx vitest run src/lib/payments/mine.test.ts` — FAIL. **Step 3: Implement**; in `account.ts` call `loadMyDebts(claim.playerKey)` only when the claim is approved; a `permission-denied` result hides the panel silently. **Step 4: Run** `npm test`, `npm run check` — PASS.
- [ ] **Step 5: Commit** `feat(account): «Мої борги» panel from playerDebts`

### Task 7: Docs, rules publish, cutover checklist

**Files:**
- Modify: `CLAUDE.md` («Attendance & debts» bullet → finance flag, `playerDebts`, next-day visibility, spec path), `docs/superpowers/specs/2026-10-27-payments-design.md` (one line at top: superseded by the 2026-12-12 spec), memory `familymafia-site-checklist.md` (finance stage 1 shipped; stages 2–3 queued).

- [ ] **Step 1: Update the docs** above. **Step 2:** `cd site && npm test && npm run check` and the rules tests — all PASS.
- [ ] **Step 3: Commit** `docs: finance stage 1`.
- [ ] **Step 4: Hand to the user (do not do these yourself without a yes):** push master (deploys); publish `firestore.rules` in the console; set `finance: true` on the treasurer's and organizers' `hosts/{email}` docs; on `/payments/` set `fromDate`, paste opening balances from «Борги» (column «До сплати»), check player statuses and the Sunday price.
