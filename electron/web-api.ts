import type { IncomingMessage, ServerResponse } from 'node:http'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { CHANNELS, type Channel, type Customer, type IpcRequest, type User } from '../src/types'
import { validateBillInput, validateCustomerLogin, validateCustomerOtpSend, validateCustomerOtpVerify, validateCustomerRegistration, validateLogin, validateOrderInput, validateOrderStatus, validateProductInput } from '../src/utils/validators'
import { createLogger } from '../src/utils/logger'
import { DELIVERY_CHARGE } from '../src/utils/helpers'
import { getPool } from './db/connection'
import { CustomerOtpError, loginCustomerWithOtp, requestCustomerOtp } from './customer-otp'
import { verifyLogin } from './repositories/users'
import * as customers from './repositories/customers'
import * as products from './repositories/products'
import * as bills from './repositories/bills'
import * as orders from './repositories/orders'
import { getDashboardStats } from './repositories/dashboard'

/**
 * Shared browser API used by both the local Node server (`npm run web`)
 * and the Vercel serverless function (`api/invoke.js`).
 *
 * Sessions are stateless signed cookies (HMAC-SHA256 with SESSION_SECRET), so they
 * keep working when Vercel runs each request on a different serverless instance.
 */

const log = createLogger('web-api')
const SESSION_COOKIE = 'bakery_session'
const SESSION_TTL_MS = 8 * 60 * 60 * 1000
const MAX_BODY_BYTES = 64 * 1024

type Session = { user?: User; customer?: Customer; expiresAt: number }
type ApiResult = { ok: true; data: unknown } | { ok: false; error: string }

export class RequestError extends Error {}

// ---------- Session secret ----------
let fallbackSecret: string | null = null
function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET
  if (secret && secret.length >= 32) return secret
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET must be set (at least 32 characters) in production')
  }
  // Local dev only: random per process, so logins reset when the server restarts.
  fallbackSecret ??= randomBytes(32).toString('hex')
  return fallbackSecret
}

function sign(value: string): string {
  return createHmac('sha256', sessionSecret()).update(value).digest('base64url')
}

function encodeSession(session: Session): string {
  const body = Buffer.from(JSON.stringify(session), 'utf8').toString('base64url')
  return `${body}.${sign(body)}`
}

function decodeSession(token: string): Session | null {
  const dot = token.lastIndexOf('.')
  if (dot <= 0) return null
  const body = token.slice(0, dot)
  const given = Buffer.from(token.slice(dot + 1))
  const expected = Buffer.from(sign(body))
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  try {
    const session = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Session
    if (typeof session.expiresAt !== 'number' || session.expiresAt <= Date.now()) return null
    return session
  } catch {
    return null
  }
}

// ---------- Cookies ----------
function isHttps(req: IncomingMessage): boolean {
  if (process.env.COOKIE_SECURE === 'true') return true
  const proto = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim()
  return proto === 'https'
}

function cookieFlags(req: IncomingMessage) {
  return `HttpOnly; SameSite=Strict; Path=/${isHttps(req) ? '; Secure' : ''}`
}

function writeSessionCookie(req: IncomingMessage, res: ServerResponse, session: Session) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${encodeSession(session)}; ${cookieFlags(req)}; Max-Age=${SESSION_TTL_MS / 1000}`)
}

function setSession(req: IncomingMessage, res: ServerResponse, value: { user?: User; customer?: Customer }) {
  writeSessionCookie(req, res, { ...value, expiresAt: Date.now() + SESSION_TTL_MS })
}

function clearSessionCookie(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; ${cookieFlags(req)}; Max-Age=0`)
}

function sessionFromRequest(req: IncomingMessage): Session | null {
  const cookie = req.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`))
  const token = cookie?.slice(SESSION_COOKIE.length + 1)
  return token ? decodeSession(token) : null
}

// ---------- Helpers ----------
export function sendJson(res: ServerResponse, result: ApiResult, status = 200) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(result))
}

/** Reads a JSON body from the raw request stream (local server). */
export async function readJsonStream(req: IncomingMessage): Promise<unknown> {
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

/** Comma-separated list of extra site origins allowed to call the API, e.g. https://my-bakery.vercel.app */
function allowedOrigins(): string[] {
  return (process.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((value) => value.trim().replace(/\/+$/, ''))
    .filter(Boolean)
}

function isAllowedOrigin(req: IncomingMessage, originUrl: URL): boolean {
  if (allowedOrigins().includes(originUrl.origin)) return true
  // Same host as the API itself (local `npm run web`, or Vercel where site + API share one domain)
  const forwardedHost = String(req.headers['x-forwarded-host'] ?? '').split(',')[0].trim()
  const requestHost = forwardedHost || req.headers.host
  return originUrl.host === requestHost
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
      setSession(req, res, { user })
      return user
    }
    case 'auth:logout': {
      clearSessionCookie(req, res)
      return null
    }
    case 'auth:me':
      return session.user ?? null
    case 'customer:register': {
      const input = payload as IpcRequest<'customer:register'>
      assertValid(validateCustomerRegistration(input))
      const customer = await customers.registerCustomer(getPool(), input)
      setSession(req, res, { customer })
      return customer
    }
    case 'customer:login': {
      const input = payload as IpcRequest<'customer:login'>
      assertValid(validateCustomerLogin(input))
      const customer = await customers.verifyCustomerLogin(getPool(), input.phone, input.password)
      if (!customer) throw new RequestError('Mobile number or password is incorrect')
      setSession(req, res, { customer })
      return customer
    }
    case 'customer:otp:send': {
      const { phone } = payload as IpcRequest<'customer:otp:send'>
      assertValid(validateCustomerOtpSend({ phone }))
      try {
        await requestCustomerOtp(getPool(), phone.trim())
      } catch (error) {
        if (error instanceof CustomerOtpError) throw new RequestError(error.message)
        throw error
      }
      return null
    }
    case 'customer:otp:verify': {
      const { phone, otp } = payload as IpcRequest<'customer:otp:verify'>
      assertValid(validateCustomerOtpVerify({ phone, otp }))
      let customer: Customer | null
      try {
        customer = await loginCustomerWithOtp(getPool(), phone.trim(), otp)
      } catch (error) {
        if (error instanceof CustomerOtpError) throw new RequestError(error.message)
        throw error
      }
      if (!customer) throw new RequestError('Mobile number or verification code is incorrect')
      setSession(req, res, { customer })
      return customer
    }
    case 'customer:me':
      return session.customer ?? null
    case 'customer:logout': {
      clearSessionCookie(req, res)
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
    case 'bills:update': {
      if (!session.user) throw new RequestError('Please sign in again')
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        throw new RequestError('Invalid bill details')
      }
      const { id, input } = payload as IpcRequest<'bills:update'>
      assertId(id)
      assertValid(validateBillInput(input))
      try {
        return await bills.updateBill(getPool(), id, input)
      } catch (err) {
        if (err instanceof Error && /left of|not available/.test(err.message)) throw new RequestError(err.message)
        throw err
      }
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


/**
 * Handles one POST /api/invoke request.
 * @param readBody returns the parsed JSON body (stream reader locally, req.body on Vercel)
 */
export async function handleApi(req: IncomingMessage, res: ServerResponse, readBody: () => Promise<unknown>) {
  try {
    if (req.method !== 'POST') {
      sendJson(res, { ok: false, error: 'POST is required for this API endpoint' }, 405)
      return
    }
    const origin = req.headers.origin
    let originUrl: URL
    try {
      if (!origin) throw new Error('Missing Origin header')
      originUrl = new URL(origin)
    } catch {
      throw new RequestError('Cross-origin request blocked')
    }
    if (!isAllowedOrigin(req, originUrl)) throw new RequestError('Cross-origin request blocked')
    if (!req.headers['content-type']?.toLowerCase().startsWith('application/json'))
      throw new RequestError('Content-Type must be application/json')

    const body = await readBody()
    if (!body || typeof body !== 'object') throw new RequestError('Invalid API request')
    const { channel, payload } = body as { channel?: unknown; payload?: unknown }
    if (typeof channel !== 'string') throw new RequestError('Invalid API channel')
    if (!CHANNELS.includes(channel as Channel)) throw new RequestError('Unknown API channel')

    const existing = sessionFromRequest(req)
    // Sliding expiry: refresh the cookie on every request while signed in
    if (existing && (existing.user || existing.customer)) writeSessionCookie(req, res, { ...existing, expiresAt: Date.now() + SESSION_TTL_MS })
    const session = existing ?? { expiresAt: Date.now() + SESSION_TTL_MS }
    const result = await dispatch(channel as Channel, payload as never, session, req, res)
    sendJson(res, { ok: true, data: result })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    if (error instanceof RequestError) sendJson(res, { ok: false, error: message }, 400)
    else {
      log.error('API request failed', error)
      if (!res.headersSent) sendJson(res, { ok: false, error: 'The request could not be completed' }, 500)
      else res.destroy()
    }
  }
}
