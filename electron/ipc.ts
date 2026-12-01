import { ipcMain } from 'electron'
import type { Channel, Customer, IpcRequest, IpcResponse, IpcResult, User } from '../src/types'
import { validateBillInput, validateCustomerLogin, validateCustomerOtpSend, validateCustomerOtpVerify, validateCustomerRegistration, validateLogin, validateOrderInput, validateOrderStatus, validateProductInput } from '../src/utils/validators'
import { createLogger } from '../src/utils/logger'
import { getPool } from './db/connection'
import { CustomerOtpError, loginCustomerWithOtp, requestCustomerOtp } from './customer-otp'
import { verifyLogin } from './repositories/users'
import * as customers from './repositories/customers'
import * as products from './repositories/products'
import * as bills from './repositories/bills'
import * as orders from './repositories/orders'
import { getDashboardStats } from './repositories/dashboard'

const log = createLogger('ipc')

/** One desktop window = one signed-in user, held only in the main process. */
let currentUser: User | null = null
let currentCustomer: Customer | null = null

type Access = 'public' | 'user' | 'admin'
type Handler<C extends Channel> = (payload: IpcRequest<C>, user: User | null) => Promise<IpcResponse<C>>

class UserError extends Error {}

function assertValid(v: { valid: boolean; errors: string[] }) {
  if (!v.valid) throw new UserError(v.errors.join('. '))
}

function handle<C extends Channel>(channel: C, access: Access, fn: Handler<C>) {
  ipcMain.handle(channel, async (_event, payload: IpcRequest<C>): Promise<IpcResult<IpcResponse<C>>> => {
    try {
      if (access !== 'public' && !currentUser) throw new UserError('Please sign in again')
      if (access === 'admin' && currentUser?.role !== 'admin') throw new UserError('Admins only')
      return { ok: true, data: await fn(payload, currentUser) }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (!(err instanceof UserError) && !(err instanceof CustomerOtpError)) log.error(`${channel} failed`, err)
      return { ok: false, error: message }
    }
  })
}

export function registerIpcHandlers() {
  handle('auth:login', 'public', async ({ username, password }) => {
    assertValid(validateLogin(username, password))
    const user = await verifyLogin(getPool(), username, password)
    if (!user) throw new UserError('Invalid username or password')
    currentUser = user
    currentCustomer = null
    log.info(`User ${user.username} signed in`)
    return user
  })
  handle('auth:logout', 'public', async () => {
    currentUser = null
    currentCustomer = null
    return null
  })
  handle('auth:me', 'public', async () => currentUser)

  ipcMain.handle('customer:register', async (_event, input) => {
    try {
      assertValid(validateCustomerRegistration(input))
      const customer = await customers.registerCustomer(getPool(), input)
      currentCustomer = customer
      currentUser = null
      return { ok: true, data: customer }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (!(err instanceof UserError)) log.error('customer:register failed', err)
      return { ok: false, error: message }
    }
  })
  ipcMain.handle('customer:login', async (_event, input) => {
    try {
      assertValid(validateCustomerLogin(input))
      const customer = await customers.verifyCustomerLogin(getPool(), input.phone, input.password)
      if (!customer) throw new UserError('Mobile number or password is incorrect')
      currentCustomer = customer
      currentUser = null
      return { ok: true, data: customer }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (!(err instanceof UserError)) log.error('customer:login failed', err)
      return { ok: false, error: message }
    }
  })
  handle('customer:otp:send', 'public', async ({ phone }) => {
    assertValid(validateCustomerOtpSend({ phone }))
    await requestCustomerOtp(getPool(), phone.trim())
    return null
  })
  handle('customer:otp:verify', 'public', async ({ phone, otp }) => {
    assertValid(validateCustomerOtpVerify({ phone, otp }))
    const customer = await loginCustomerWithOtp(getPool(), phone.trim(), otp)
    if (!customer) throw new UserError('Mobile number or verification code is incorrect')
    currentCustomer = customer
    currentUser = null
    return customer
  })
  ipcMain.handle('customer:me', async () => ({ ok: true, data: currentCustomer }))
  ipcMain.handle('customer:logout', async () => {
    currentCustomer = null
    return { ok: true, data: null }
  })

  handle('products:list', 'user', (opts) => products.listProducts(getPool(), opts ?? {}))
  handle('products:create', 'admin', async (data) => {
    assertValid(validateProductInput(data))
    return products.createProduct(getPool(), data)
  })
  handle('products:update', 'admin', async ({ id, data }) => {
    assertValid(validateProductInput(data))
    return products.updateProduct(getPool(), id, data)
  })
  handle('products:delete', 'admin', async ({ id }) => {
    await products.deactivateProduct(getPool(), id)
    return null
  })

  handle('storefront:products', 'public', () => products.listProducts(getPool()))
  ipcMain.handle('orders:create', async (_event, input) => {
    try {
      if (!currentCustomer) throw new UserError('Sign in to your customer account before placing an order')
      assertValid(validateOrderInput(input))
      try {
        return { ok: true, data: await orders.createOrder(getPool(), input, currentCustomer) }
      } catch (err) {
        if (err instanceof Error && /left of|not available/.test(err.message)) throw new UserError(err.message)
        throw err
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (!(err instanceof UserError)) log.error('orders:create failed', err)
      return { ok: false, error: message }
    }
  })
  handle('orders:list', 'admin', () => orders.listOrders(getPool()))
  ipcMain.handle('orders:mine', async () => {
    try {
      if (!currentCustomer) throw new UserError('Sign in to see your orders')
      return { ok: true, data: await orders.listCustomerOrders(getPool(), currentCustomer.id) }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (!(err instanceof UserError)) log.error('orders:mine failed', err)
      return { ok: false, error: message }
    }
  })
  handle('orders:update-status', 'admin', async ({ id, status }) => {
    if (!validateOrderStatus(status)) throw new UserError('Choose a valid order status')
    return orders.updateOrderStatus(getPool(), id, status)
  })
  handle('bills:create', 'user', async (input, user) => {
    assertValid(validateBillInput(input))
    try {
      return await bills.createBill(getPool(), input, user!.id)
    } catch (err) {
      // Stock / availability problems are meant for the cashier to read.
      if (err instanceof Error && /left of|not available/.test(err.message)) throw new UserError(err.message)
      throw err
    }
  })
  handle('bills:update', 'user', async (payload) => {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new UserError('Invalid bill details')
    }
    const { id, input } = payload
    if (!Number.isSafeInteger(id) || id <= 0) throw new UserError('Invalid record ID')
    assertValid(validateBillInput(input))
    try {
      return await bills.updateBill(getPool(), id, input)
    } catch (err) {
      if (err instanceof Error && /left of|not available/.test(err.message)) throw new UserError(err.message)
      throw err
    }
  })
  handle('bills:list', 'user', (filter) => bills.listBills(getPool(), filter ?? {}))
  handle('bills:get', 'user', ({ id }) => bills.getBill(getPool(), id))

  handle('dashboard:stats', 'user', () => getDashboardStats(getPool()))
}
