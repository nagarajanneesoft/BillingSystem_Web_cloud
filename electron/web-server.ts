import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { randomBytes } from 'node:crypto'
import path from 'node:path'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { CHANNELS, type Channel, type Customer, type IpcRequest, type User } from '../src/types'
import { validateBillInput, validateCustomerLogin, validateCustomerRegistration, validateLogin, validateOrderInput, validateOrderStatus, validateProductInput } from '../src/utils/validators'
import { createLogger } from '../src/utils/logger'
import { DELIVERY_CHARGE } from '../src/utils/helpers'
import { closeDatabase, getPool, initDatabase } from './db/connection'
import { verifyLogin } from './repositories/users'
import * as customers from './repositories/customers'
import * as products from './repositories/products'
import * as bills from './repositories/bills'
import * as orders from './repositories/orders'
import { getDashboardStats } from './repositories/dashboard'

const log = createLogger('web')
const SESSION_COOKIE = 'bakery_session'
const SESSION_TTL_MS = 8 * 60 * 60 * 1000
const MAX_BODY_BYTES = 64 * 1024
const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist-web')

type Session = { user?: User; customer?: Customer; expiresAt: number }
type ApiResult = { ok: true; data: unknown } | { ok: false; error: string }
const sessions = new Map<string, Session>()

class RequestError extends Error {}

function sendJson(res: ServerResponse, result: ApiResult, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(result))
}

// Set COOKIE_SECURE=true when the site is served over https (Vercel, Railway, Render…).
const COOKIE_FLAGS = `HttpOnly; SameSite=Strict; Path=/${process.env.COOKIE_SECURE === 'true' ? '; Secure' : ''}`

function setSessionCookie(res: ServerResponse, token: string) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${token}; ${COOKIE_FLAGS}; Max-Age=${SESSION_TTL_MS / 1000}`)
}

function clearSessionCookie(res: ServerResponse) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; ${COOKIE_FLAGS}; Max-Age=0`)
}

/** Comma-separated list of extra site origins allowed to call the API, e.g. https://my-bakery.vercel.app */
function allowedOrigins(): string[] {
  return (process.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((value) => value.trim().replace(/\/+$/, ''))
    .filter(Boolean)
}

function isAllowedOrigin(req: IncomingMessage, originUrl: URL): boolean {
  if (allowedOrigins().includes(originUrl.origin)) return true
  // Same host as the server itself (local `npm run web`, or frontend + API on one host)
  const forwardedHost = String(req.headers['x-forwarded-host'] ?? '').split(',')[0].trim()
  const requestHost = forwardedHost || req.headers.host
  if (originUrl.host === requestHost) return true
  return false
}

function sessionFromRequest(req: IncomingMessage): { token: string | null; session: Session | null } {
  const cookie = req.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`))
  const token = cookie?.slice(SESSION_COOKIE.length + 1) ?? null
  const session = token ? sessions.get(token) ?? null : null
  if (session && session.expiresAt <= Date.now()) {
    sessions.delete(token!)
    return { token, session: null }
  }
  if (session) session.expiresAt = Date.now() + SESSION_TTL_MS
  return { token, session }
}

function createSession(res: ServerResponse, value: { user?: User; customer?: Customer }) {
  const token = randomBytes(32).toString('hex')
  sessions.set(token, { ...value, expiresAt: Date.now() + SESSION_TTL_MS })
  setSessionCookie(res, token)
  return sessions.get(token)!
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let length = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    length += buffer.length
    if (length > MAX_BODY_BYTES) throw new RequestError('Request body is too large')
    chunks.push(buffer)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
  } catch {
    throw new RequestError('Request body must be valid JSON')
  }
}

function assertValid(value: { valid: boolean; errors: string[] }) {
  if (!value.valid) throw new RequestError(value.errors.join('. '))
}

function assertId(id: unknown): asserts id is number {
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0)
    throw new RequestError('Invalid record ID')
}

async function dispatch<C extends Channel>(
  channel: C,
  payload: IpcRequest<C>,
  session: Session,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<unknown> {
  switch (channel) {
    case 'auth:login': {
      const { username, password } = payload as IpcRequest<'auth:login'>
      assertValid(validateLogin(username, password))
      const user = await verifyLogin(getPool(), username, password)
      if (!user) throw new RequestError('Invalid username or password')
      const { token } = sessionFromRequest(req)
      if (token) sessions.delete(token)
      createSession(res, { user })
      return user
    }
    case 'auth:logout': {
      const { token } = sessionFromRequest(req)
      if (token) sessions.delete(token)
      clearSessionCookie(res)
      return null
    }
    case 'auth:me':
      return session.user ?? null
    case 'customer:register': {
      const input = payload as IpcRequest<'customer:register'>
      assertValid(validateCustomerRegistration(input))
      const customer = await customers.registerCustomer(getPool(), input)
      const { token } = sessionFromRequest(req)
      if (token) sessions.delete(token)
      createSession(res, { customer })
      return customer
    }
    case 'customer:login': {
      const input = payload as IpcRequest<'customer:login'>
      assertValid(validateCustomerLogin(input))
      const customer = await customers.verifyCustomerLogin(getPool(), input.phone, input.password)
      if (!customer) throw new RequestError('Mobile number or password is incorrect')
      const { token } = sessionFromRequest(req)
      if (token) sessions.delete(token)
      createSession(res, { customer })
      return customer
    }
    case 'customer:me':
      return session.customer ?? null
    case 'customer:logout': {
      const { token } = sessionFromRequest(req)
      if (token) sessions.delete(token)
      clearSessionCookie(res)
      return null
    }
    case 'storefront:products':
      return products.listProducts(getPool())
    case 'products:list': {
      if (!session.user) throw new RequestError('Please sign in again')
      return products.listProducts(getPool(), payload as IpcRequest<'products:list'>)
    }
    case 'products:create': {
      if (session.user?.role !== 'admin') throw new RequestError('Admins only')
      const input = payload as IpcRequest<'products:create'>
      assertValid(validateProductInput(input))
      return products.createProduct(getPool(), input)
    }
    case 'products:update': {
      if (session.user?.role !== 'admin') throw new RequestError('Admins only')
      const { id, data } = payload as IpcRequest<'products:update'>
      assertId(id)
      assertValid(validateProductInput(data))
      return products.updateProduct(getPool(), id, data)
    }
    case 'products:delete': {
      if (session.user?.role !== 'admin') throw new RequestError('Admins only')
      const { id } = payload as IpcRequest<'products:delete'>
      assertId(id)
      await products.deactivateProduct(getPool(), id)
      return null
    }
    case 'orders:create': {
      if (!session.customer) throw new RequestError('Sign in to your customer account before placing an order')
      const input = payload as IpcRequest<'orders:create'>
      assertValid(validateOrderInput(input))
      return orders.createOrder(getPool(), input, session.customer, DELIVERY_CHARGE)
    }
    case 'orders:list':
      if (session.user?.role !== 'admin') throw new RequestError('Admins only')
      return orders.listOrders(getPool())
    case 'orders:mine':
      if (!session.customer) throw new RequestError('Sign in to see your orders')
      return orders.listCustomerOrders(getPool(), session.customer.id)
    case 'orders:update-status': {
      if (session.user?.role !== 'admin') throw new RequestError('Admins only')
      const { id, status } = payload as IpcRequest<'orders:update-status'>
      assertId(id)
      if (!validateOrderStatus(status)) throw new RequestError('Choose a valid order status')
      return orders.updateOrderStatus(getPool(), id, status)
    }
    case 'bills:create': {
      if (!session.user) throw new RequestError('Please sign in again')
      const input = payload as IpcRequest<'bills:create'>
      assertValid(validateBillInput(input))
      return bills.createBill(getPool(), input, session.user.id)
    }
    case 'bills:list':
      if (!session.user) throw new RequestError('Please sign in again')
      return bills.listBills(getPool(), payload as IpcRequest<'bills:list'>)
    case 'bills:get':
      if (!session.user) throw new RequestError('Please sign in again')
      const { id } = payload as IpcRequest<'bills:get'>
      assertId(id)
      return bills.getBill(getPool(), id)
    case 'dashboard:stats':
      if (!session.user) throw new RequestError('Please sign in again')
      return getDashboardStats(getPool())
  }
}

async function handleApi(req: IncomingMessage, res: ServerResponse) {
  const origin = req.headers.origin
  let originUrl: URL
  try {
    if (!origin) throw new Error('Missing Origin header')
    originUrl = new URL(origin)
  } catch {
    throw new RequestError('Cross-origin request blocked')
  }
  if (!isAllowedOrigin(req, originUrl))
    throw new RequestError('Cross-origin request blocked')
  if (!req.headers['content-type']?.toLowerCase().startsWith('application/json'))
    throw new RequestError('Content-Type must be application/json')

  const body = await readJson(req)
  if (!body || typeof body !== 'object') throw new RequestError('Invalid API request')
  const { channel, payload } = body as { channel?: unknown; payload?: unknown }
  if (typeof channel !== 'string') throw new RequestError('Invalid API channel')
  if (!CHANNELS.includes(channel as Channel)) throw new RequestError('Unknown API channel')

  const { session } = sessionFromRequest(req)
  const result = await dispatch(channel as Channel, payload as never, session ?? { expiresAt: Date.now() + SESSION_TTL_MS }, req, res)
  sendJson(res, { ok: true, data: result })
}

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
      if (pathname !== '/api/invoke' || req.method !== 'POST') {
        const status = pathname === '/api/invoke' ? 405 : 404
        sendJson(res, { ok: false, error: status === 405 ? 'POST is required for this API endpoint' : 'API endpoint not found' }, status)
        return
      }
      void handleApi(req, res).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error)
        if (error instanceof RequestError) sendJson(res, { ok: false, error: message }, 400)
        else {
          log.error('Web request failed', error)
          if (!res.headersSent) sendJson(res, { ok: false, error: 'The request could not be completed' }, 500)
          else res.destroy()
        }
      })
      return
    }
    const operation = serveStatic(req, res)
    void operation.catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error)
      if (error instanceof RequestError) sendJson(res, { ok: false, error: message }, 400)
      else {
        log.error('Web request failed', error)
        if (!res.headersSent) sendJson(res, { ok: false, error: 'The request could not be completed' }, 500)
        else res.destroy()
      }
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
