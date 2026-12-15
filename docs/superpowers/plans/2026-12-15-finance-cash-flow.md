# Finance stage 2a: «Рух коштів» Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A finance-only page `/payments/cash/` with a cash/card journal and Cash Balance, plus visible old-debt
repayment (with a method) and «+ Борг» on `/payments/`.

**Architecture:** Pure logic in `site/src/lib/cash/cash.ts` builds the balance and journal from manual `cashEntries`,
the evenings ledger (`buildLedger(...).days`) and `paymentRecords`; Firestore access in `site/src/lib/cash/store.ts`;
HTML in `site/src/lib/cash/render.ts`; page script `site/src/scripts/cash.ts`. Same sign-in and `finance` flag as
`/payments/`. Rules in `firestore.rules`.

**Tech Stack:** Astro static site, TypeScript, Firebase JS SDK (Firestore), vitest; Firestore rules tests with the emulator.

**Spec:** `docs/superpowers/specs/2026-12-15-finance-cash-flow-design.md`

## Global Constraints
- Work on `master` (CLAUDE.md). Never push to `feature/flutter_migration`.
- Access: finance users only — `hosts/{email}.finance == true` (`isFinance()` in rules, `user.finance` on the page). Admins are not implicitly finance.
- Start date = `payments/config.fromDate`; nothing dated before it counts. No separate cash start date.
- All cash counts as the club's (Луна's); evening marks' `receiver` is ignored by the balance.
- Organizer/judge pay are manual expenses; nothing subtracts `orgPay` automatically.
- Evening card income at face value; bank commission is a manual expense «Комісія банку».
- Amounts: `0 < amount ≤ 1 000 000` for entries; rounding for display and the check to 2 decimals.
- Comments ≤ 200 chars, categories ≤ 60, accounts list ≤ 30, account name ≤ 60.
- UI text in Ukrainian; every user/stored text escaped with `esc` (`site/src/lib/appeals/render.ts`).
- Rules: publish the whole `firestore.rules` from an up-to-date master **before** pushing code; verify line count and that `isFinance` is present in the console afterwards.

## Review Focus
1. A repayment (`paymentRecords`) without `method` dated ≥ fromDate → not in the balance, listed under «Без способу оплати»; after its method is set it counts once. (Task 2 test `record without method is listed, not counted`.)
2. A transfer cash→card of 500 → cash −500, card +500, total unchanged. (Task 2 test `transfer moves money between methods`.)
3. Unsaved evenings since fromDate add 0 and are counted in `unsavedEvenings`; an evening saved with subscription/free rows adds only its cash/card. (Task 2 tests.)
4. Float sums like 149.25 + 0.1 accumulate without showing 6413.659999 — balance and check rounded to cents. (Task 2 test `rounds to cents`.)
5. «+ Борг» then saving the settings form must not restore the old opening: the settings form is re-filled after any opening change. (Task 4 step on `delete cf.dataset.filled`; manual check in Task 6.)

---

### Task 1: Firestore rules for cash entries, cash config and repayment method

**Files:**
- Modify: `firestore.rules` (after `match /paymentRecords/{id}`)
- Test: `firebase/rules-test/rules.test.ts` (inside `describe('payments')`, reuse `FIN`, `ADMIN`, `HOST`, `as`, `rec`)

**Interfaces:**
- Produces: collection `cashEntries/{id}` `{date, kind, amount, method, category, note, createdAt, createdBy, createdByEmail, updatedAt, updatedBy, updatedByEmail}`; doc `payments/cash` `{opening: {cash, card}, accounts: [{name, amount, inCard}], updatedAt, updatedBy, updatedByEmail}`; `paymentRecords` optional `method` + update of `method` only (with `updatedAt`, `updatedBy`, `updatedByEmail`).

- [ ] **Step 1: Write failing tests** `describe('cash')` in `rules.test.ts`:
  - `only finance reads and writes cash entries`: `setDoc(cashEntries/E1, entry(FIN))` succeeds; get by FIN succeeds; get/set by ADMIN, HOST, anon fail; `updateDoc` by FIN changing `amount` to 200 with stamp succeeds; `deleteDoc` by FIN succeeds.
  - `entry shape`: fails for `kind: 'gift'`, `method: 'crypto'`, `amount: 0`, `amount: 1000001`, `date: '15.12.2026'`, `note` of 201 chars, `category: ''`, extra key `x`, `createdBy` ≠ uid.
  - `cash config`: FIN sets `{opening: {cash: 100, card: 50.5}, accounts: [{name: 'Монобанк', amount: 10, inCard: true}], ...stamp}` OK; ADMIN fails; extra key fails; `opening` not a map fails; delete fails.
  - `repayment method`: create `rec(FIN, {method: 'card'})` OK; `method: 'x'` fails; `updateDoc` by FIN of a record setting only `method: 'cash'` + stamp OK; update changing `amount` fails; update by ADMIN fails.
  - Helper: `const entry = (u, extra = {}) => ({ date: '2026-12-05', kind: 'expense', amount: 8000, method: 'cash', category: 'Оренда', note: '', createdAt: serverTimestamp(), createdBy: u.uid, createdByEmail: u.email, updatedAt: serverTimestamp(), updatedBy: u.uid, updatedByEmail: u.email, ...extra })`. Updates send `updatedAt: serverTimestamp(), updatedBy, updatedByEmail` and keep the created fields.

- [ ] **Step 2: Run, expect failures**
  Run (bash): `cd firebase/rules-test && JAVA_HOME="/c/Program Files/Android/AndroidStudio/jbr" PATH="$JAVA_HOME/bin:$PATH" npm test`
  Expected: the new `cash` tests FAIL, all others PASS.

- [ ] **Step 3: Implement the rules**
  - `cashEntries/{id}`: `validEntry(d)`: `keys().hasOnly/hasAll` of the 12 fields; `kind in ['income','expense','transfer']`; `method in ['cash','card']`; `isNum(amount) && amount > 0 && amount <= 1000000`; date regex as `paymentRecords`; `category is string && size 1..60`; `note is string && size <= 200`; `adminStamp(d)`. Create: `isFinance() && validEntry && createdAt == request.time && createdBy == auth.uid && createdByEmail == email()`. Update: `isFinance() && validEntry && created* unchanged`. Read/delete: `isFinance()`.
  - `match /payments/cash`: read `isFinance()`; create/update `isFinance()` with keys exactly `opening, accounts, updatedAt, updatedBy, updatedByEmail`, `opening is map && opening.keys().hasOnly(['cash','card']) && isNum(opening.cash) && isNum(opening.card)` (negative allowed — overdraft), `accounts is list && accounts.size() <= 30`, `adminStamp`; delete false. Must sit **before** any wildcard and not conflict with `match /payments/config`.
  - `paymentRecords`: allowed keys + optional `method in ['cash','card']` (and optional `updatedAt, updatedBy, updatedByEmail`); `allow update: if isFinance() && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['method','updatedAt','updatedBy','updatedByEmail']) && request.resource.data.method in ['cash','card'] && adminStamp(request.resource.data)`.

- [ ] **Step 4: Run, expect all PASS** (same command).

- [ ] **Step 5: Commit** `feat(rules): cash entries, cash config, repayment method` (do **not** publish yet — Task 6).

---

### Task 2: Pure cash logic

**Files:**
- Create: `site/src/lib/cash/categories.ts`, `site/src/lib/cash/cash.ts`, `site/src/lib/cash/cash.test.ts`
- Modify: `site/src/lib/payments/payments.ts` (`PaymentRecord`, `DebtSnapshot.records`, `toSnapshot`, `snapshotFromDoc`) + its test

**Interfaces:**
- Consumes: `DayView` (`date`, `saved`, `totals.cash`, `totals.card`, `rows.length`), `PaymentRecord` from `payments.ts`.
- Produces:
  ```ts
  // categories.ts
  export const INCOME_CATEGORIES: readonly string[];   // spec list + 'Абонементи', without 'Ігрові вечори'
  export const EXPENSE_CATEGORIES: readonly string[];  // spec list (21)
  export const TRANSFER_CATEGORY = 'Переміщення';
  export const EVENING_CATEGORY = 'Ігрові вечори';
  export const REPAYMENT_CATEGORY = 'Погашення боргу';
  // payments.ts
  export type PayMethod = 'cash' | 'card';
  PaymentRecord gains `method?: PayMethod`; DebtSnapshot.records items gain `method?: PayMethod` (absent when unset, never null)
  // cash.ts
  export type EntryKind = 'income' | 'expense' | 'transfer';
  export interface CashEntry { id: string; date: string; kind: EntryKind; amount: number; method: PayMethod; category: string; note: string; byEmail: string }
  export interface CashAccount { name: string; amount: number; inCard: boolean }
  export interface CashConfig { opening: { cash: number; card: number }; accounts: CashAccount[] }
  export const EMPTY_CASH: CashConfig; // opening 0/0, accounts []
  export interface CashRow { id: string; date: string; kind: EntryKind; amount: number; method: PayMethod; category: string; note: string; auto: 'evening' | 'repayment' | null; ref: string }
  export interface CashView {
    fromDate: string;
    balance: { cash: number; card: number; total: number };
    accounts: { inCard: number; check: number; outside: number };
    rows: CashRow[];            // newest first (date desc, then manual before auto, then id)
    unsavedEvenings: number;
    noMethod: PaymentRecord[];  // ≥ fromDate, no method
  }
  export function buildCash(input: { fromDate: string; config: CashConfig; entries: CashEntry[]; days: DayView[]; records: PaymentRecord[] }): CashView;
  export function monthTotals(rows: CashRow[], month: string /* 'YYYY-MM' */): { income: { cash: number; card: number }; expense: { cash: number; card: number } };
  export function months(rows: CashRow[], today: string): string[]; // distinct 'YYYY-MM' desc, always includes today's month
  export function cashConfigFromDoc(d: unknown): CashConfig;   // missing → EMPTY_CASH; non-numbers → 0; invalid accounts dropped
  export function entryFromDoc(id: string, d: Record<string, unknown>): CashEntry | null; // invalid kind/method → null
  ```
  Auto rows: per saved evening one row per method with a non-zero sum (`id: 'ev-<date>-<method>'`, category `EVENING_CATEGORY`, note `'<n> гравців'`, `ref` = date); per record with method (`id: 'rec-<id>'`, category `REPAYMENT_CATEGORY`, note = player + (note ? ' · ' + note : ''), `ref` = player). Transfers count as neither income nor expense in `monthTotals`.

- [ ] **Step 1: Write failing tests** in `cash.test.ts` (build small `DayView`-shaped objects; cast with `as DayView`):
  - `empty fromDate gives opening only and no rows`: `fromDate: ''`, opening `{cash: 100, card: 50}` → balance `{cash: 100, card: 50, total: 150}`, `rows: []`.
  - `evenings, entries and repayments add up`: fromDate `2026-12-01`, opening `{cash: 1000, card: 500}`; saved day 12-05 totals cash 300 card 450 (5 rows); entry expense cash 800 «Оренда» 12-05; income card 1000 «Корпоративи» 12-06; record 12-07 amount 200 method 'card'; entry dated 11-30 ignored; day 11-30 ignored → cash `1000+300−800 = 500`, card `500+450+1000+200 = 2150`, total 2650; rows length 5, first row date 12-07.
  - `transfer moves money between methods`: transfer method 'cash' 500 → cash −500, card +500, total unchanged; `monthTotals` excludes it.
  - `unsaved evening adds nothing and is counted`: day `saved: false` totals cash 0 → `unsavedEvenings: 1`, no auto row.
  - `record without method is listed, not counted`: record without method ≥ fromDate → in `noMethod`, balance unchanged; same record dated before fromDate → not in `noMethod`.
  - `check compares card with card accounts`: card 2150, accounts `[{Монобанк 2000 inCard}, {ФОП 150 inCard}, {Банка «На щось» 13645 !inCard}]` → `inCard 2150, check 0, outside 13645`.
  - `rounds to cents`: opening card 0.1, evening card 149.25, entry income card 0.2 → card `149.55` exactly (`toBe`).
  - `monthTotals` for `'2026-12'` on the first test's rows → income `{cash: 300, card: 1650}`, expense `{cash: 800, card: 0}`.
  - `months` → `['2026-12']` for today `2026-12-15`; with a row in 2027-01 and today 2026-12-15 → `['2027-01','2026-12']`.
  - `cashConfigFromDoc(undefined)` → `EMPTY_CASH`; `{opening: {cash: 'x', card: 5}}` → `{cash: 0, card: 5}`; account `{name: 1}` dropped. `entryFromDoc('E', {...valid, method: 'btc'})` → `null`; valid doc → `CashEntry` with `byEmail` from `createdByEmail`.
  - In `payments.test.ts`: `toSnapshot keeps a record's method` (method 'cash' → snapshot record has `method: 'cash'`; record without method → no `method` key); `snapshotFromDoc` round-trips both.
- [ ] **Step 2: Run** `cd site && npm test -- src/lib/cash src/lib/payments` → new tests FAIL.
- [ ] **Step 3: Implement** `categories.ts`, the `payments.ts` type/snapshot changes, and `cash.ts` (round with `Math.round(x * 100) / 100` at the end of each sum).
- [ ] **Step 4: Run** same command → all PASS; then `npm test` → all PASS.
- [ ] **Step 5: Commit** `feat(cash): balance and journal logic`.

---

### Task 3: Firestore store for cash and repayment method

**Files:**
- Create: `site/src/lib/cash/store.ts`
- Modify: `site/src/lib/payments/store.ts` (`records` mapping reads `method`; `addRecord` takes `method`; new `setRecordMethod`, `setOpening`)

**Interfaces:**
- Consumes: `CashEntry`, `CashConfig`, `EMPTY_CASH`, `PayMethod` (Task 2); `ClubAdmin` (`lib/club/store`); `loadPayments` (`PaymentsData`).
- Produces:
  ```ts
  // cash/store.ts
  export interface CashData { payments: PaymentsData; config: CashConfig; entries: CashEntry[] }
  export async function loadCash(): Promise<CashData>;          // loadPayments() + payments/cash + cashEntries, in parallel where possible
  export const saveCashConfig: (c: CashConfig, u: ClubAdmin) => Promise<void>;
  export const addEntry: (e: Omit<CashEntry, 'id' | 'byEmail'>, u: ClubAdmin) => Promise<unknown>;
  export const updateEntry: (id: string, e: Omit<CashEntry, 'id' | 'byEmail'>, u: ClubAdmin) => Promise<void>; // keeps created*, sets update stamp
  export const deleteEntry: (id: string) => Promise<void>;
  // payments/store.ts
  addRecord(r: Omit<PaymentRecord, 'id' | 'byEmail'> & { method: PayMethod }, u)
  export const setRecordMethod: (id: string, method: PayMethod, u: ClubAdmin) => Promise<void>;
  export const setOpening: (player: string, amount: number, u: ClubAdmin) => Promise<void>; // updateDoc(payments/config, new FieldPath('opening', player), amount === 0 ? deleteField() : amount, + stamp)
  ```
  Reading `payments/cash`: missing doc → `EMPTY_CASH`; non-numbers → 0; accounts filtered to valid `{name: string, amount: number, inCard: boolean}`. Reading entries: skip docs with an invalid `kind`/`method`.
- [ ] **Step 1:** Implement (thin Firestore wrappers over `cashConfigFromDoc` / `entryFromDoc` from Task 2; no new unit tests).
- [ ] **Step 2: Run** `cd site && npm test && npm run check` → tests PASS, `astro check` reports 0 errors.
- [ ] **Step 3: Commit** `feat(cash): firestore store; repayment method`.

---

### Task 4: `/payments/` — tabs, visible repayment with method, «+ Борг», method in «Мої борги»

**Files:**
- Create: `site/src/components/FinanceTabs.astro` (`<nav class="fin-tabs">` with «Вечори» → `payments/`, «Рух коштів» → `payments/cash/`, prop `active: 'evenings' | 'cash'`)
- Modify: `site/src/pages/payments/index.astro`, `site/src/lib/payments/render.ts` (`debtTable`), `site/src/scripts/payments.ts`, `site/src/lib/payments/mine.ts`, tests `render.test.ts`, `mine.test.ts`

**Interfaces:**
- Consumes: `addRecord` (with `method`), `setRecordMethod`, `setOpening` (Task 3).
- Produces: `debtTable(players, o)` unchanged signature; options gain `debtFor: string | null` (player whose «+ Борг» form is open).
- [ ] **Step 1: Failing tests** in `render.test.ts`:
  - each debtor row has `data-act="pay"` button text «Оплата» and `data-act="debt"` button «+ Борг»;
  - the open pay form contains radios `name="method"` values `cash` and `card`, both `required`, none checked;
  - a record without method in the open details shows buttons `data-act="set-method"` `data-method="cash"`/`"card"` with `data-id`;
  - `debtFor: 'A'` renders `form.fin-debt[data-p="A"]` with `input[name="amount"]` valued at A's current opening;
  - above the table a `form.fin-debt-new` with a roster datalist input `name="player"` and `amount`.
  In `mine.test.ts`: a record with `method: 'card'` renders «карта»; without method renders as today.
- [ ] **Step 2: Run** `cd site && npm test -- src/lib/payments` → FAIL.
- [ ] **Step 3: Implement**
  - `render.ts` per the tests; the details still open on the name click.
  - `payments.ts` (script): `pay` submit reads `method` (refuse with `say('Вибери: готівка чи карта.', true)` if none); `set-method` click → `run(u => setRecordMethod(id, method, u), 'Спосіб оплати збережено.')`; `debt` click toggles `debtFor`; `fin-debt`/`fin-debt-new` submit → validate number (negative allowed, `Number.isFinite`), name in roster via `data.resolve` (else `say('«X» немає в ростері', true)`), then `run(async u => { await setOpening(player, amount, u); delete $('config').dataset.filled; debtFor = null; }, ...)`.
  - `index.astro`: `<FinanceTabs active="evenings" />` under the page head.
  - `mine.ts`: append `готівка`/`карта` to a record's line when `method` is set.
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** `feat(payments): visible repayment with method, +Борг, finance tabs`.

---

### Task 5: Page `/payments/cash/`

**Files:**
- Create: `site/src/pages/payments/cash/index.astro`, `site/src/lib/cash/render.ts`, `site/src/lib/cash/render.test.ts`, `site/src/scripts/cash.ts`
- Modify: `site/src/layouts/Base.astro` only if `active` needs `'payments'` for this page (reuse `'payments'`).

**Interfaces:**
- Consumes: `buildLedger` (payments), `buildCash`, `monthTotals`, `months` (Task 2), store (Task 3), `FinanceTabs` (Task 4), `onClubUser/signIn/signOutUser`, `kyivToday`, `esc`.
- Produces (render.ts):
  ```ts
  export function balanceBox(v: CashView): string;
  export function journal(rows: CashRow[], o: { month: string; months: string[]; editing: string | null }): string;
  export function entryForm(o: { kind: EntryKind; entry?: CashEntry; today: string }): string; // form.cash-entry[data-kind][data-id?]
  export function cashSettings(c: CashConfig, fromDate: string): string; // form#cash-config
  export function noMethodList(records: PaymentRecord[]): string;
  ```
- [ ] **Step 1: Failing tests** in `render.test.ts`:
  - `balanceBox` shows «Готівка», «Карта», «Разом» with the values; `check` 0 → element `.cash-check.ok`; non-zero → `.cash-check.bad` with the difference; `unsavedEvenings: 2` → text «Не збережено вечорів: 2»; `fromDate: ''` → text containing «Задай дату початку на сторінці Вечори».
  - `journal`: only rows of the chosen month; auto rows have class `auto`, the label «авто» and no edit/delete buttons; manual rows have `data-act="edit"` and `data-act="del"`; expense amounts prefixed «−», income «+», transfer shown as «Готівка → Карта»; footer shows `monthTotals`; a note `<script>` is escaped.
  - `entryForm({kind: 'expense'})` has a `select[name=category]` with exactly `EXPENSE_CATEGORIES`; `kind: 'income'` → `INCOME_CATEGORIES`; `kind: 'transfer'` → no category select, method labelled «Звідки»; amount `min="0.01" step="0.01"`; note `maxlength="200"`; date defaults to `today`.
  - `cashSettings` renders opening cash/card inputs and one row per account (name, amount, `inCard` checkbox) plus an empty row to add one.
- [ ] **Step 2: Run** `cd site && npm test -- src/lib/cash` → FAIL.
- [ ] **Step 3: Implement** render.ts; the page (`Base title="Рух коштів" active="payments"`, same access box markup as `/payments/`, `<FinanceTabs active="cash" />`, containers `#balance`, `#no-method`, `#journal`, `#entry`, `#cash-config`, `#msg`); `scripts/cash.ts` modelled on `scripts/payments.ts` (`run`, `busy`, `lockButtons`, `say`, `explainError`): load → `buildLedger(data.payments)` → `buildCash({fromDate: data.payments.cfg.fromDate, config, entries, days: ledger.days, records: data.payments.records})`; buttons «+ Дохід», «+ Витрата», «Переміщення» open `entryForm`; edit fills it; delete asks `confirm('Видалити запис?')`; month select re-renders the journal; settings save validates names non-empty ≤ 60 and numbers finite; «Без способу оплати» rows use `setRecordMethod`.
- [ ] **Step 4: Run** `npm test`, `npm run check` (0 errors) and `npm run build` (needs local `site/data`; succeeds, check-dist passes).
- [ ] **Step 5: Commit** `feat(cash): /payments/cash/ page`.

---

### Task 6: Docs, rules publish, deploy, verify

**Files:** `CLAUDE.md` («Attendance & debts» bullet: add the cash page, `cashEntries`, `payments/cash`, repayment `method`), memory `familymafia-site-checklist.md` (stage 2a done).
- [ ] **Step 1:** Update CLAUDE.md; commit `docs: cash flow page`.
- [ ] **Step 2:** `git pull --ff-only`; full `cd site && npm test`, rules tests (Task 1 command), `npm run build` — all pass.
- [ ] **Step 3:** Publish rules: copy the whole `firestore.rules` into the console Rules editor, Publish (ask the user first if the click is blocked), reload, confirm the newest version's last line number equals `wc -l firestore.rules` and the text contains `cashEntries` and `isFinance`.
- [ ] **Step 4:** `git push origin master`; `gh run watch` the «Web site» run → success; `curl -sI https://familymafia.club/payments/cash/` → 200 with fresh `Last-Modified`.
- [ ] **Step 5:** Tell the user what Луна should do first: on «Рух коштів» → Налаштування enter the 01.12 opening cash/card and the bank amounts; on «Вечори» set the method of any repayments made since 01.12.
