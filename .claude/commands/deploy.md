---
description: Build a Windows installer for the bakery counter PC
argument-hint: "[version, e.g. 1.2.0]"
allowed-tools: Bash(npm run *), Bash(npm version *), Read
---

Prepare a release build of Bakery Billing.

1. If `$ARGUMENTS` is a version number, run `npm version $ARGUMENTS --no-git-tag-version`.
2. Run `npm run typecheck` and `npm test`. Stop and report if either fails.
3. Run `npm run dist` (electron-builder → `release/`).
4. Report the installer path and size, and remind the user that the counter PC needs a `.env`
   with `MYSQL_*` settings in `%APPDATA%\Bakery Billing\` (see `.env.example`).
