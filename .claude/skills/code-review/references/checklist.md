# Review checklist

## Money & billing
- [ ] Totals come from `calculateBillTotals` / `round2`; no ad-hoc `toFixed` math.
- [ ] `electron/repositories/bills.ts` recomputes totals from **DB** prices, not renderer values.
- [ ] Discount applied before tax; percentages validated 0–100.
- [ ] Bill creation stays inside one transaction; `rollback` on every error path; connection released in `finally`.
- [ ] Stock is checked under `FOR UPDATE` and decremented in the same transaction.

## SQL
- [ ] Every value passed via `?` placeholders (`db.query(sql, params)`).
- [ ] No user input in identifiers (table/column names, ORDER BY direction) unless whitelisted.
- [ ] `LIMIT` values are clamped numbers.
- [ ] New columns added to `electron/db/schema.ts` with `IF NOT EXISTS`-safe migrations.

## IPC boundary
- [ ] New channel added to `IpcContract` **and** `CHANNELS` in `src/types/index.ts`.
- [ ] Handler in `electron/ipc.ts` has the right access level (`public` / `user` / `admin`).
- [ ] Input is validated in the main process (renderer validation is UX only).
- [ ] Nothing in `src/components` or `src/services` imports `electron`, `mysql2`, `node:*`.

## React
- [ ] Effects have correct dependency arrays; no fetch loops.
- [ ] Errors from `invoke` are caught and shown (`.alert`), not swallowed.
- [ ] Buttons that save are disabled while saving (no double bills).

## Tests
- [ ] New pure logic in `src/utils` has unit tests.
- [ ] Repository changes covered in `tests/integration`.
