# Public stats hub (`/stats/`)

## Why
The stats pages (Огляд, Рекорди, Турніри, Річні турніри, Таймлайн клубу, Приріст клубу) are ready but sit in the
admin-only header menu. Players should find and browse them comfortably, on phones too.

## Approaches
- **A. «Статистика» tab + hub page `/stats/` with cards and a teaser fact each** — picked. Keeps the header short on
  phones; facts invite a click. Costs one new page.
- B. Make the «Адмін ▾» dropdown public as «Статистика ▾» — cheapest, but a dropdown hides what is inside and is
  awkward on phones.
- C. Links from player/season pages into stats — most work, no single entry; a later complement to A.

## Design
- Header nav for everyone: Сезон · Гравці · Річний рейтинг · Статистика (`/stats/`). The stats pages' `active` keys
  highlight «Статистика».
- Admin menu keeps only Debug.
- Player page: «Призові місця на турнірах» becomes public (drop `ADMIN_GROUPS`; counts go into the total).
- `/stats/`: 6 cards, 2–3 columns on desktop, 1 on phone. Whole card is a link. Each card: title, one-line
  description, one fact computed at build from the same JSON the page uses:
  - Рекорди: top row of one category (e.g. streaks); plus links to its 10 categories.
  - Огляд: city win %.
  - Турніри: most podiums leader.
  - Річні турніри: latest champion.
  - Таймлайн: most seasons played.
  - Приріст: players in the current season.
- Fact wording is the builder's call; the user reviews it on the page.

## Non-goals
- Page weight of Таймлайн (1.3 MB) / Приріст (0.8 MB).
- A «Пари гравців» page (possible 7th card later).
