---
name: code-review
description: Review TypeScript/React/Electron/MySQL changes in the bakery billing app for correctness, money-math bugs, SQL safety and IPC boundary violations. Use when asked to review code, a diff, or a PR in this repo.
---

# Code review — Bakery Billing

## Process

1. Determine scope (diff, path, or whole `src/` + `electron/`).
2. Run the SQL scanner: `node .claude/skills/code-review/scripts/check-sql.mjs [path]`.
   It flags template-literal SQL that interpolates variables. Review each hit — interpolating a
   fixed whitelist (e.g. `where.join(' AND ')`) is fine; interpolating user input is a **blocker**.
3. Walk the checklist in [references/checklist.md](references/checklist.md).
4. Write the report using [assets/review-template.md](assets/review-template.md).

## Severity

- **Blocker** – wrong money, lost/duplicated bills, stock going negative, SQL injection, renderer reaching Node/DB, auth bypass.
- **Major** – unhandled error paths, missing validation in `electron/ipc.ts`, broken types across `IpcContract`.
- **Minor** – naming, duplication, UI copy, missing tests for new logic.

Only report findings you can point to with `file:line` and a concrete failure scenario. Don't pad the report.
