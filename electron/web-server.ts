import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import path from 'node:path'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { createLogger } from '../src/utils/logger'
import { closeDatabase, initDatabase } from './db/connection'
import { handleApi, readJsonStream, sendJson } from './web-api'

/**
 * Long-running Node server for the browser version (`npm run web`, Railway, Render…).
 * Serves the built frontend from dist-web and the API at POST /api/invoke.
 * On Vercel the same API runs as a serverless function instead (electron/vercel-handler.ts).
 */

const log = createLogger('web')
const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist-web')

function contentType(filePath: string) {
  if (filePath.endsWith('.html')) return 'text/html; charset=utf-8'
  if (filePath.endsWith('.js')) return 'text/javascript; charset=utf-8'
  if (filePath.endsWith('.css')) return 'text/css; charset=utf-8'
  if (filePath.endsWith('.svg')) return 'image/svg+xml'
  if (filePath.endsWith('.png')) return 'image/png'
  if (filePath.endsWith('.ico')) return 'image/x-icon'
  return 'application/octet-stream'
}

async function serveStatic(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end()
    return
  }
  let pathname: string
  try {
    pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)
  } catch {
    res.writeHead(400).end('Invalid URL')
    return
  }
  const requestedPath = pathname === '/' ? '/index.html' : pathname
  const filePath = path.resolve(distDir, `.${requestedPath}`)
  if (!filePath.startsWith(`${distDir}${path.sep}`)) {
    res.writeHead(400).end('Invalid path')
    return
  }
  try {
    const data = await readFile(filePath)
    res.writeHead(200, { 'Content-Type': contentType(filePath), 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'" })
    if (req.method === 'HEAD') res.end()
    else res.end(data)
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found')
      return
    }
    throw error
  }
}

async function start() {
  dotenv.config()
  const webEnvPath = path.join(process.env.APPDATA ?? '', 'Bakery Billing', '.env')
  dotenv.config({ path: webEnvPath })
  await initDatabase()

  const server = createServer((req, res) => {
    const pathname = new URL(req.url ?? '/', 'http://localhost').pathname
    if (pathname.startsWith('/api/')) {
      if (pathname !== '/api/invoke') {
        sendJson(res, { ok: false, error: 'API endpoint not found' }, 404)
        return
      }
      void handleApi(req, res, () => readJsonStream(req))
      return
    }
    void serveStatic(req, res).catch((error: unknown) => {
      log.error('Web request failed', error)
      if (!res.headersSent) sendJson(res, { ok: false, error: 'The request could not be completed' }, 500)
      else res.destroy()
    })
  })

  // Cloud hosts (Railway, Render) give the port in PORT and need HOST=0.0.0.0
  const port = Number(process.env.PORT ?? process.env.WEB_PORT ?? 4173)
  const host = process.env.HOST ?? '127.0.0.1'
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('WEB_PORT must be between 1 and 65535')
  server.listen(port, host, () => log.info(`Web app ready at http://${host}:${port}`))
  const shutdown = () => server.close(() => { void closeDatabase().finally(() => process.exit(0)) })
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

void start().catch(async (error: unknown) => {
  log.error('Could not start local web app', error)
  await closeDatabase()
  process.exitCode = 1
})
