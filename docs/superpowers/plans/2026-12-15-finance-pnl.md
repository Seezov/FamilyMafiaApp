# Finance stage 2b: P&L Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A finance-only page `/payments/pnl/` with income/expense per category per month, the result, and the forgone income of free games.

**Architecture:** `buildPnl` in `site/src/lib/cash/pnl.ts` reads the same data as the cash page (`loadCash()` → `buildLedger(payments).days`, `cashEntries`, `paymentRecords`); `pnl-render.ts` makes the table; `scripts/pnl.ts` loads and renders; `FinanceTabs` gains a third tab.

**Tech Stack:** Astro, TypeScript, Firebase JS SDK, vitest.

**Spec:** `docs/superpowers/specs/2026-12-15-finance-pnl-design.md`

## Global Constraints
- Finance users only (`user.finance`); no new Firestore data or rules.
- Months from `fromDate` month to today's Kyiv month; nothing before `fromDate`; nothing while `fromDate` is empty (show the same note as the cash page).
- Transfers excluded; repayments without a method excluded; unsaved evenings add nothing.
- `ORGANIZER_FREE_VALUE = 100`. Rounded to cents. UI in Ukrainian; `esc` on all text.

## Review Focus
1. An evening on 30.11 with fromDate 01.12 → not in any month.
2. A December entry and a January entry → two columns, «Разом» = their sum.
3. Float sums (149.25 + 0.1) show cents, not 6413.659999.
4. A category used only in one month still shows a row; an unused one is hidden.
5. An organizer row in an unsaved evening is not counted.

---

### Task 1: `buildPnl`
**Files:** Create `site/src/lib/cash/pnl.ts`, `site/src/lib/cash/pnl.test.ts`.
**Interfaces — Produces:**
```ts
export const ORGANIZER_FREE_VALUE = 100;
export const EVENINGS_ROW = 'Ігрові вечори'; export const REPAYMENTS_ROW = 'Погашення боргів';
export interface PnlRow { name: string; byMonth: Record<string, number>; total: number }
export interface PnlView {
  months: string[];                 // 'YYYY-MM', newest first; [] when fromDate is empty
  income: PnlRow[]; expense: PnlRow[];
  incomeTotal: PnlRow; expenseTotal: PnlRow; result: PnlRow;   // result = income − expense
  freePlayers: PnlRow; freeOrganizers: PnlRow; orgPayRef: PnlRow;
  unsavedEvenings: number;
}
export function buildPnl(input: { fromDate: string; today: string; entries: CashEntry[]; days: DayView[]; records: PaymentRecord[] }): PnlView;
```
- [ ] Tests (fail first): fromDate '' → months []; Dec evening cash 300 card 450 + Dec expense «Оренда» 8000 + Jan income «Корпоративи» 1000 + Dec repayment card 200 + Dec transfer 500 + Nov evening ignored → months ['2027-01','2026-12'] (today 2027-01-10), «Ігрові вечори» Dec 750, «Погашення боргів» Dec 200, «Корпоративи» Jan 1000 total 1000, «Оренда» Dec 8000, incomeTotal Dec 950 Jan 1000, expenseTotal Dec 8000, result Dec −7050 total −6050; unused categories absent but the two auto rows present even at 0; rows ordered as the category lists; free: saved day with totals.free 150 and two rows status «Організатор» → freePlayers 150, freeOrganizers 200; unsaved day with organizer → not counted, unsavedEvenings 1; orgPayRef = Σ org.amount of saved days; cents: 149.25 + 0.1 → 149.35.
- [ ] Implement; `cd site && npm test -- src/lib/cash` passes. Commit `feat(pnl): monthly P&L logic`.

### Task 2: Page `/payments/pnl/`
**Files:** Create `site/src/lib/cash/pnl-render.ts` (+ test), `site/src/pages/payments/pnl/index.astro`, `site/src/scripts/pnl.ts`; modify `site/src/components/FinanceTabs.astro` (`active: 'evenings' | 'cash' | 'pnl'`, third link «P&L»), `site/src/styles/finance.css`.
**Interfaces — Produces:** `export function pnlTable(v: PnlView): string;` and `export function pnlNote(v: PnlView, fromDate: string): string;`
- [ ] Tests (fail first): header has «Стаття», month names («Грудень 2026») newest first and «Разом»; sections «Доходи», «Витрати», «Фінансовий результат» (negative result has class `neg`), «Недоотриманий дохід» with «Гравці»/«Організатори», «Оплата оргу (розрахунок)» row has class `ref`; zero cells render «–»; `pnlNote` with fromDate '' says «Задай дату початку на сторінці Вечори»; unsavedEvenings 2 → «Не збережено вечорів: 2»; category names escaped.
- [ ] Page: same access box as `/payments/cash/`, `<FinanceTabs active="pnl" />`, `#note`, `#pnl`; script loads `loadCash()`, builds ledger and `buildPnl`, renders. `npm test`, `npm run check`, `npm run build` pass. Commit `feat(pnl): /payments/pnl/ page`.

### Task 3: Docs and ship
- [ ] CLAUDE.md finance bullet: one sentence on `/payments/pnl/`. Memory checklist: stage 2b. Commit `docs: P&L page`.
- [ ] Final review; then (with the owner's yes) push, watch «Web site», `curl -sI https://familymafia.club/payments/pnl/` → 200.
