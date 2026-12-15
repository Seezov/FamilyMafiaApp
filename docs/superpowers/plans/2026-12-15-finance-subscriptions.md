# Finance stage 3: subscriptions and the free-evening bank — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A finance tab /payments/subs/ for subscriptions and free-evening grants, played evenings counted from the
saved evenings, hints in the evening table, sales flowing into «Рух коштів» and P&L.

**Architecture:** Pure logic in `site/src/lib/subs/subs.ts` (types, dates, assignment, form parsing), Firestore client
in `lib/subs/store.ts`, HTML in `lib/subs/render.ts`, page + script like /payments/pnl/. The evening renderer and the
cash/P&L builders take an optional subs view / subscription list.

**Tech Stack:** Astro, TypeScript, Firebase JS SDK, vitest (no DOM), Firestore rules + emulator tests.

**Spec:** `docs/superpowers/specs/2026-12-15-finance-subscriptions-design.md`

## Global Constraints

- Work on master. No npx: use npm scripts. Site tests: `cd site && npm test`; `npm run check`; `npm run build`.
- Rules tests: `cd firebase/rules-test && JAVA_HOME="/c/Program Files/Android/AndroidStudio/jbr" PATH="$JAVA_HOME/bin:$PATH" npm test`.
- Types table (name, price, evenings, days): Безлімітний 2000/21/37, Стандарт 1850/17/30, Безлімітний школяр 1350/21/37,
  Стандарт школяр 1150/17/30, Винагорода 0/17/30.
- Freeze: resume = F + 7, new end = resume + (end − F). Freeze week [F, F+7) covers nothing.
- Bank reason string exactly `з банку`. Category `Абонементи`.
- Collections `subscriptions`, `freeGrants`; finance-only; stamps as `cashEntries`.
- Only saved evenings count; sales count from `fromDate` on (same as other cash rows).
- UI copy in Ukrainian; tests assert HTML with strings/regexes.

## Review Focus

1. Two subscriptions of one player overlapping in time: evenings go to the earliest bought with evenings left, then the next.
2. A subscription edited (freeze added) after evenings were assigned: recomputed from scratch, evenings in the freeze week become not backed.
3. A day with «Абон.» before the subscription's bought date or after its end: not backed, warning shown.
4. Price 0 («Винагорода») adds no cash row; a sale before fromDate adds none.
5. A grant whose `until` passed still counts evenings dated before it (used), but no longer shows as «банк: N».

---

### Task 1: Rules for subscriptions and freeGrants

**Files:** Modify `firestore.rules` (after `cashEntries`); Test `firebase/rules-test/rules.test.ts` (new `describe('subs')`).

- [ ] Tests: finance user creates a valid subscription and a valid grant; a non-finance host cannot read either; a
  subscription with method 'x', price −1, evenings 0, or an extra key is denied; update keeping created* is allowed,
  changing createdBy is denied; delete by finance allowed.
- [ ] Run rules tests, see the new ones fail.
- [ ] Rules. `validSub(d)`: keys exactly player, type, bought, price, evenings, days, method, receiver, freeze, before,
  note + created*/updated*; player string 1..60; type string 1..40; bought date regex; price num 0..1e6; evenings int
  1..100; days int 1..400; method in cash/card; receiver string ≤60; freeze '' or date; before int 0..100; note ≤200;
  adminStamp. `validGrant(d)`: player 1..60, count int 1..500, reason ≤100, given/until dates; adminStamp.
  create/update/delete/read as cashEntries.
- [ ] Rules tests pass. Commit `feat(rules): subscriptions and free-evening grants`.

### Task 2: Pure model `lib/subs/subs.ts`

**Interfaces (produces):**
```ts
export interface SubType { name: string; price: number; evenings: number; days: number }
export const SUB_TYPES: readonly SubType[];
export const BANK_REASON = 'з банку';
export const SUBSCRIPTION_CATEGORY = 'Абонементи';
export interface Subscription { id: string; player: string; type: string; bought: string; price: number; evenings: number;
  days: number; method: PayMethod; receiver: string; freeze: string; before: number; note: string }
export interface FreeGrant { id: string; player: string; count: number; reason: string; given: string; until: string }
export function addDays(date: string, n: number): string;
export function subEnd(s: Subscription): { end: string; resume: string };      // resume '' without freeze
export interface SubView extends Subscription { end: string; resume: string; dates: string[]; used: number; left: number; valid: boolean }
export interface GrantView extends FreeGrant { dates: string[]; used: number; left: number; valid: boolean }
export interface Unbacked { date: string; player: string; kind: 'sub' | 'bank' }
export interface SubsView { subs: SubView[]; grants: GrantView[]; unbacked: Unbacked[];
  /** Per player: left on valid subscriptions (null = none valid), left in valid grants (0 = none). */
  status: Map<string, { subLeft: number | null; bankLeft: number }> }
export function buildSubs(input: { subs: Subscription[]; grants: FreeGrant[]; days: DayView[]; today: string }): SubsView;
export function readSub(f: Record<string, string>): Omit<Subscription, 'id'> | string;
export function readGrant(f: Record<string, string>): Omit<FreeGrant, 'id'> | string;
export function subFromDoc(id: string, d: Record<string, unknown>): Subscription | null;
export function grantFromDoc(id: string, d: Record<string, unknown>): FreeGrant | null;
```
**Files:** Create `site/src/lib/subs/subs.ts`, `site/src/lib/subs/subs.test.ts`.

- [ ] Tests (write first, see fail): addDays across month end; subEnd without/with freeze (bought 2026-12-01 days 30 →
  end 2026-12-31; freeze 2026-12-10 → resume 2026-12-17, end 2027-01-07); buildSubs: evenings with subscription mark
  counted (used = before + assigned, left, valid); overlap goes earliest-bought first then next; date in freeze week →
  unbacked; date after end → unbacked; unsaved day ignored; bank: `free === 'з банку'` assigned to grant expiring first,
  none → unbacked; status map (expired grant not in bankLeft; expired subscription → subLeft null); readSub errors
  (no player, unknown method, evenings 0) and success (numbers parsed, freeze ''/date); readGrant errors/success;
  fromDoc rejects bad shapes.
- [ ] Implement. Evenings come from `days.filter(d => d.saved)` rows: `r.pay.subscription` → sub, `r.pay.free === BANK_REASON` → bank. Process all evenings by date ascending.
- [ ] Tests pass. Commit `feat(subs): subscription and grant model`.

### Task 3: Store, render, page /payments/subs/

**Files:** Create `site/src/lib/subs/store.ts` (`loadSubs(): Promise<{subs, grants}>`, `saveSub(id|null, s, u)`,
`deleteSub(id)`, `saveGrant(id|null, g, u)`, `deleteGrant(id)` — create stamps created* like `addEntry`, update via
updateDoc), `site/src/lib/subs/render.ts` (`subsTable(v: SubsView, today)`, `subForm(s?: Subscription, roster, orgs)`,
`grantsTable(v)`, `grantForm(g?, roster)`), `render.test.ts`, `site/src/pages/payments/subs/index.astro`,
`site/src/scripts/subs.ts`; Modify `FinanceTabs.astro` (add 'subs' «Абонементи»), `styles/finance.css`.

- [ ] Render tests first: table shows player, type, «до DD.MM.YYYY», «зіграно X з N», «лишилось», valid/expired state,
  expired rows inside `<details>`; escaping of player/note; subForm pre-fills type select with SUB_TYPES and data-price/
  data-evenings/data-days attributes; method radios; grants table/form likewise.
- [ ] Implement; script: auth as pnl script, loads payments + subs, builds ledger days, buildSubs, renders; type select
  change fills price/evenings/days; submit → readSub → resolve name against roster → save → refresh; edit/delete buttons
  (delete asks `confirm`).
- [ ] Tests, `npm run check` pass. Commit `feat(subs): subscriptions tab`.

### Task 4: Hints in the evening table

**Files:** Modify `site/src/lib/payments/render.ts` (dayBlock option `subs?: SubsView`), `render.test.ts`,
`site/src/scripts/payments.ts` (load subs alongside payments; `bank-free` handler fills the row's `free` input).

- [ ] Tests first: a row of a player with a valid subscription shows «абонемент: лишилось 6»; bank left shows «банк: 2»
  and a `data-act="bank-free"` button; an unbacked sub mark on that date gives «⚠ Скай: абонемент не знайдено…», a bank
  one «⚠ Скай: у банку немає вечорів на цю дату»; without `subs` nothing changes.
- [ ] Implement, tests + check pass. Commit `feat(payments): subscription and bank hints on evenings`.

### Task 5: Sales in «Рух коштів» and P&L

**Files:** Modify `lib/cash/categories.ts` (drop 'Абонементи' from INCOME_CATEGORIES), `lib/cash/cash.ts`
(`buildCash` input `subs?: Subscription[]`; rows `auto: 'subscription'`, id `sub-<id>`, category SUBSCRIPTION_CATEGORY,
note `<player> · <type>`), `lib/cash/pnl.ts` (`buildPnl` input `subs?`; row after repayments), render where `auto`
labels rows, `scripts/cash.ts`, `scripts/pnl.ts` (load subs), tests.

- [ ] Tests first: sale on bought date with its method counted in balance; price 0 and before fromDate skipped; P&L
  «Абонементи» row by bought month placed right after «Погашення боргів»; old manual «Абонементи» entry merges into it.
- [ ] Implement, tests pass. Commit `feat(cash): subscription sales in cash flow and P&L`.

### Task 6: Docs

- [ ] CLAUDE.md: «Абонементи» paragraph in Attendance & debts. Commit `docs: subscriptions tab`.
