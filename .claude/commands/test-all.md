---
description: Run typecheck, unit, integration and (optionally) e2e tests and summarise failures
argument-hint: "[e2e]"
allowed-tools: Bash(npm run *), Bash(npm test), Read, Grep
---

Run the full test suite and report results.

1. `npm run typecheck`
2. `npm test` (unit)
3. `npm run test:integration` — if it is skipped because `MYSQL_TEST_DATABASE` is unset, say so; don't count it as passing.
4. If `$ARGUMENTS` contains `e2e`, also run `npm run test:e2e`.

For each failure, show the test name, the assertion message, and the most likely cause in the source (with `file:line`). Do not fix anything unless asked.
