# Bakery Billing System

Desktop point-of-sale for a small bakery: **React 18 + Vite 5** renderer, **Electron 33** shell, **MySQL** via `mysql2`. TypeScript everywhere.

## Commands

| Task | Command |
| --- | --- |
| Run app (dev, hot reload) | `npm run dev` |
| Typecheck | `npm run typecheck` |
| Unit tests | `npm test` |
| Integration tests (needs MySQL + `MYSQL_TEST_DATABASE`) | `npm run test:integration` |
| E2E (Playwright + Electron) | `npm run test:e2e` |
| Production build / installer | `npm run build` / `npm run dist` |

Run `npm run typecheck && npm test` before declaring any change done.

## Layout

- `electron/main.ts` – window + app lifecycle. `electron/preload.ts` – exposes `window.api.invoke` for whitelisted channels only.
- `electron/ipc.ts` – every IPC handler, with auth/role checks and validation. **The only entry point into the DB.**
- `electron/db/` – pool, schema (auto-applied on start), seed data. `electron/repositories/` – all SQL.
- `db/schema.sql`, `db/seed.sql` – the same schema/seed as plain SQL. Change `electron/db/schema.ts` and these together (`tests/unit/schema.test.ts` fails if they drift).
- `src/types/index.ts` – shared types and the `IpcContract` (channel → request/response). Add new channels here first.
- `src/services/` – renderer wrappers (`api.ts` typed invoke, `auth.ts`, `database.ts`).
- `src/utils/` – `helpers.ts` (bill math, formatting), `validators.ts`, `logger.ts`. Shared by main and renderer.
- `src/components/<feature>/` – `auth`, `dashboard`, `search`, `billing`, `products`, `bills`, `layout`.
- `tests/unit`, `tests/integration`, `tests/e2e`. Architecture notes: `docs/architecture.md`.

## Rules

- **Never** import `mysql2`, `electron` or Node APIs from `src/` (except `src/types`, `src/utils`, which must stay pure). Renderer talks to main only through `src/services/api.ts`.
- All SQL uses `?` placeholders. No string-built SQL from user input. Run `node .claude/skills/code-review/scripts/check-sql.mjs` to scan.
- Money: compute with `calculateBillTotals` / `round2` only. The main process recomputes totals from DB prices — never trust totals sent by the renderer.
- Bills are saved in a transaction with `SELECT … FOR UPDATE` on products; keep stock changes inside it.
- Products are soft-deleted (`is_active = 0`) because `bill_items` reference them.
- Adding an IPC channel: `IpcContract` + `CHANNELS` in `src/types` → handler in `electron/ipc.ts` (pick `public`/`user`/`admin`) → wrapper in `src/services/database.ts`.
- UI currency is INR via `formatCurrency`; dates via `formatDateTime`.
- Default logins seeded on first run: `admin/admin123`, `cashier/cashier123`.

## Claude Code setup in this repo

- Slash commands: `/review`, `/deploy`, `/test-all`, `/bootstrap` (`.claude/commands/`).
- Skills: `code-review`, `text-writer`, `security-audit`, `refactor` (`.claude/skills/`).
- Subagents: `code-reviewer`, `test-writer`, `security-auditor`, `devops-sre` (`.claude/agents/`).
- Hook: `.claude/hooks/protect-files.mjs` blocks edits to `.env`, lockfile and build output.
- MCP: `mysql` server (read-only) in `.mcp.json` for inspecting data.
- Plugin: `bakery-tools` in `.claude/plugins/my-plugin` (adds `/daily-sales`).
