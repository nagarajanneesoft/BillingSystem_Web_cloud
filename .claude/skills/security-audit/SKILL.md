---
name: security-audit
description: Audit the bakery billing Electron app for security issues — Electron hardening, IPC exposure, SQL injection, auth/roles, secrets and dependency vulnerabilities. Use when asked for a security review or audit.
---

# Security audit — Bakery Billing

Work through each area and record findings as **Critical / High / Medium / Low** with `file:line`, an exploit scenario and a fix.

## 1. Electron hardening (`electron/main.ts`, `electron/preload.ts`)
- `contextIsolation: true`, `nodeIntegration: false`, sandbox not disabled.
- `setWindowOpenHandler` denies new windows; no `webSecurity: false`.
- CSP in `index.html` has no `unsafe-eval` and no remote script sources.
- Preload exposes only `invoke` and rejects channels not in `CHANNELS`. No raw `ipcRenderer` leak.

## 2. IPC & authorization (`electron/ipc.ts`)
- Every channel's access level is right: product writes are `admin`; billing is `user`.
- Session (`currentUser`) is only set by `auth:login` after bcrypt verification.
- All payloads are validated in main, including types (numbers really numbers, ids integers).

## 3. SQL (`electron/repositories/`)
- Run `node .claude/skills/code-review/scripts/check-sql.mjs`.
- Confirm every interpolated fragment is a constant or whitelist.

## 4. Secrets & data
- `.env` is gitignored and never logged. `logger` calls don't print passwords or hashes.
- Default seeded passwords (`admin123`, `cashier123`) are flagged as a finding for production installs.
- MySQL user should have rights only on the app database (recommend a dedicated user, not `root`).

## 5. Dependencies
- Run `npm audit --omit=dev` and report High/Critical items with upgrade paths.

Finish with a prioritised fix list. Don't change code unless the user asks.
