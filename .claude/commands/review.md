---
description: Review uncommitted changes (or a given path) against the project rules
argument-hint: "[path]"
allowed-tools: Bash(git diff *), Bash(git status), Bash(node .claude/skills/code-review/scripts/check-sql.mjs*), Read, Grep, Glob
---

Review the code changes for this bakery billing app.

Scope: if `$ARGUMENTS` is given, review that path; otherwise review `git diff HEAD` (fall back to the whole `src/` and `electron/` folders if there is no git history).

Use the **code-review** skill. In particular:
1. Run `node .claude/skills/code-review/scripts/check-sql.mjs` and include its findings.
2. Check every rule in `CLAUDE.md` → "Rules".
3. Report findings using the skill's template, most severe first. Do not edit files.
