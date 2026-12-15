# Finance stage 2b: P&L by month — short design

Follows `2026-12-15-finance-cash-flow-design.md` (stage 2a). Approved by the owner 2026-12-15 («так» to approach A and the calls below).

## Why
Луна's sheet has a «P&L» tab: income and expenses per category per month and the month's result. Stage 2a moved the
journal to `/payments/cash/`; the P&L can now be computed from the same data, so she can stop keeping that tab.

## Approaches
- **A. Third tab `/payments/pnl/` (chosen):** a «category × month» table like her sheet; the finance tabs already exist.
- B. A block at the bottom of «Рух коштів»: less work, but the page gets long and a wide month table does not fit there.

## What it shows
Months from `payments/config.fromDate` to the current Kyiv month, newest first (columns), plus a «Разом» column.
- **Доходи:** «Ігрові вечори» = cash + card of saved evenings by the evening's month; «Погашення боргів» = repayments with
  a method by their date (my call: money that came in, though the sheet has no such row); then every income category of
  `INCOME_CATEGORIES` from manual `cashEntries` (kind income). Total.
- **Витрати:** every `EXPENSE_CATEGORIES` category from `cashEntries` (kind expense). Total.
- **Фінансовий результат** = доходи − витрати.
- **Недоотриманий дохід (безкоштовні ігри)**, outside the result, as the sheet: «Гравці» = the due of rows marked free
  (`totals.free` of saved evenings); «Організатори» = number of rows with status «Організатор» in saved evenings × 100
  (the sheet's constant; Луна did not say why 100 — my call to keep it, as `ORGANIZER_FREE_VALUE`).
- **Довідково (сірим):** «Оплата оргу (розрахунок)» = Σ `org.amount` of saved evenings — not in the result (organizer pay is
  a manual expense «Оплата оргу», paused now).
- Transfers are not in the P&L. Unsaved evenings add nothing; the page shows how many there are.
- Categories with zero in every month are hidden except the two automatic income rows.

## Constraints
Same access as the other finance pages (finance flag, Google sign-in). No new Firestore data or rules. Pure logic in
`site/src/lib/cash/pnl.ts`, tested on concrete numbers; HTML in `site/src/lib/cash/pnl-render.ts`; script
`site/src/scripts/pnl.ts`; amounts rounded to cents; all text escaped.
