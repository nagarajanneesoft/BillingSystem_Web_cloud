import type { IncomingMessage, ServerResponse } from 'node:http'
import { createLogger } from '../src/utils/logger'
import { initDatabase } from './db/connection'
import { handleApi, RequestError, sendJson } from './web-api'

/**
 * Vercel serverless entry for POST /api/invoke.
 * Built by `npm run build:api` into api/invoke.js (all app code bundled in one file,
 * so Vercel does not need to resolve the TypeScript imports itself).
 *
 * Required Vercel env vars: MYSQL_HOST, MYSQL_PORT, MYSQL_USER, MYSQL_PASSWORD,
 * MYSQL_DATABASE, MYSQL_SSL=true (TiDB Cloud), SESSION_SECRET (32+ random chars).
 */

const log = createLogger('vercel')

// Reused across requests while the serverless instance stays warm.
let ready: Promise<unknown> | null = null
function ensureDatabase() {
  ready ??= initDatabase().catch((error: unknown) => {
    ready = null // retry on the next request
    throw error
  })
  return ready
}

/** Short, password-free reason so the cause is visible in the browser and in Vercel logs. */
function describeDbError(error: unknown): string {
  const missing = ['MYSQL_HOST', 'MYSQL_USER', 'MYSQL_PASSWORD'].filter((key) => !process.env[key])
  if (missing.length) return `missing environment variable(s) ${missing.join(', ')} — add them in Vercel and Redeploy`
  const err = error as { code?: string; message?: string }
  const message = String(err?.message ?? error).slice(0, 200)
  switch (err?.code) {
    case 'ENOTFOUND': return `host "${process.env.MYSQL_HOST}" not found — check MYSQL_HOST`
    case 'ETIMEDOUT':
    case 'ECONNREFUSED': return `cannot reach ${process.env.MYSQL_HOST}:${process.env.MYSQL_PORT ?? 3306} — check MYSQL_HOST and MYSQL_PORT (TiDB uses 4000)`
    case 'ER_ACCESS_DENIED_ERROR': return 'wrong user or password — check MYSQL_USER (with its prefix, e.g. 2abc.root) and MYSQL_PASSWORD'
    default:
      if (/insecure transport|SSL|TLS/i.test(message)) return `${message} — set MYSQL_SSL=true`
      return `${err?.code ?? 'error'}: ${message}`
  }
}

type VercelRequest = IncomingMessage & { body?: unknown }

export default async function handler(req: VercelRequest, res: ServerResponse) {
  try {
    await ensureDatabase()
  } catch (error) {
    log.error('Database connection failed', error)
    sendJson(res, { ok: false, error: `Database connection failed: ${describeDbError(error)}` }, 500)
    return
  }

  await handleApi(req, res, async () => {
    let body: unknown
    try {
      body = req.body // Vercel parses JSON bodies for us
    } catch {
      throw new RequestError('Request body must be valid JSON')
    }
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body)
      } catch {
        throw new RequestError('Request body must be valid JSON')
      }
    }
    return body
  })
}
