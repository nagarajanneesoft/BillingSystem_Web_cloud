#!/usr/bin/env node
// Flags SQL built with template-literal interpolation, the main SQL-injection risk in this codebase.
// Usage: node .claude/skills/code-review/scripts/check-sql.mjs [dir-or-file ...]   (default: electron src)
import fs from 'node:fs'
import path from 'node:path'

const targets = process.argv.slice(2).length ? process.argv.slice(2) : ['electron', 'src']
// Case-sensitive on purpose: SQL in this repo is uppercase, so UI text like "from billing" isn't flagged.
const SQL_KEYWORDS = /\b(SELECT|INSERT|UPDATE|DELETE|WHERE|FROM|ORDER BY|LIMIT|VALUES)\b/
const TEMPLATE_WITH_EXPR = /`[^`]*\$\{[^}]+\}[^`]*`/gs

function* walk(p) {
  const stat = fs.statSync(p)
  if (stat.isFile()) {
    if (/\.(ts|tsx|js|mjs)$/.test(p)) yield p
    return
  }
  for (const name of fs.readdirSync(p)) {
    if (name === 'node_modules' || name.startsWith('dist')) continue
    yield* walk(path.join(p, name))
  }
}

let hits = 0
for (const target of targets) {
  if (!fs.existsSync(target)) continue
  for (const file of walk(target)) {
    const text = fs.readFileSync(file, 'utf8')
    for (const m of text.matchAll(TEMPLATE_WITH_EXPR)) {
      if (!SQL_KEYWORDS.test(m[0])) continue
      const line = text.slice(0, m.index).split('\n').length
      const exprs = [...m[0].matchAll(/\$\{([^}]+)\}/g)].map((e) => e[1].trim())
      console.log(`${file.split(path.sep).join('/')}:${line}  interpolates: ${exprs.join(', ')}`)
      hits++
    }
  }
}

console.log(hits ? `\n${hits} interpolated SQL string(s) — verify each uses only whitelisted fragments.` : 'No interpolated SQL found.')
