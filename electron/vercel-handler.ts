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

type VercelRequest = IncomingMessage & { body?: unknown }

export default async function handler(req: VercelRequest, res: ServerResponse) {
  try {
    await ensureDatabase()
  } catch (error) {
    log.error('Database connection failed', error)
    sendJson(res, { ok: false, error: 'Database connection failed. Check the MYSQL_* environment variables in Vercel.' }, 500)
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
