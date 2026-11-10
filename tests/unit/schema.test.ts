import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { SCHEMA_STATEMENTS, SEED_PRODUCTS } from '../../electron/db/schema'

const squash = (sql: string) => sql.replace(/\s+/g, ' ').trim()

describe('db/*.sql stay in sync with electron/db/schema.ts', () => {
  it('schema.sql contains every CREATE TABLE the app runs', () => {
    const file = squash(readFileSync('db/schema.sql', 'utf8'))
    for (const stmt of SCHEMA_STATEMENTS) expect(file).toContain(squash(stmt))
  })

  it('seed.sql contains every seeded product', () => {
    const file = readFileSync('db/seed.sql', 'utf8').replace(/ AS \w+/g, '')
    for (const [name, category, price, unit, stock] of SEED_PRODUCTS) {
      expect(file).toContain(`'${name}', '${category}', ${price}, '${unit}', ${stock}`)
    }
  })
})
