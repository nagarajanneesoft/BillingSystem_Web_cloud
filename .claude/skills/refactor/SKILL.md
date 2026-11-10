---
name: refactor
description: Safely refactor code in the bakery billing app without changing behaviour — extract components/hooks, split repositories, tidy types. Use when asked to refactor, clean up, restructure or simplify code.
---

# Refactor — Bakery Billing

## Ground rules
1. **Behaviour must not change.** Run `npm run typecheck && npm test` before and after; both must pass.
2. Make one kind of change per step (rename, extract, move) so each is easy to review.
3. Keep the layer boundaries from `CLAUDE.md`: components → services → IPC → repositories → MySQL.
4. Don't introduce new libraries (state managers, ORMs, UI kits) unless the user asks.

## Common moves in this codebase
- **Repeated fetch + error state in components** → extract a `useAsync`-style hook under `src/hooks/`.
- **Large component** (>200 lines, e.g. `BillingScreen.tsx`) → split presentational parts into siblings in the same feature folder (as done with `Cart.tsx`, `Receipt.tsx`).
- **Row → domain mapping** duplicated → keep one `toX(row)` per repository file.
- **New shared shape** → add to `src/types/index.ts`, never redefine locally.
- **Money logic** found outside `src/utils/helpers.ts` → move it there and add a unit test.

## Finish
Summarise what moved where, confirm tests still pass (paste the counts), and list anything you noticed but deliberately left alone.
