import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Pool } from 'mysql2/promise'
import { closeDatabase, configFromEnv, initDatabase } from '../../electron/db/connection'
import { verifyLogin } from '../../electron/repositories/users'
import { createProduct, getProduct } from '../../electron/repositories/products'
import { createBill, listBills } from '../../electron/repositories/bills'
import { createOrder, listCustomerOrders, listOrders, updateOrderStatus } from '../../electron/repositories/orders'
import { registerCustomer, verifyCustomerLogin } from '../../electron/repositories/customers'
import { getDashboardStats } from '../../electron/repositories/dashboard'

// Runs against a real MySQL server. Set MYSQL_TEST_DATABASE in .env to enable.
const testDb = process.env.MYSQL_TEST_DATABASE

describe.skipIf(!testDb)('bills repository (MySQL)', () => {
  let db: Pool
  let cashierId: number
  let customer: Awaited<ReturnType<typeof registerCustomer>>

  beforeAll(async () => {
    db = await initDatabase(configFromEnv(testDb))
    await db.query('SET FOREIGN_KEY_CHECKS = 0')
    for (const t of ['order_items', 'orders', 'customers', 'bill_items', 'bills', 'products']) await db.query(`TRUNCATE TABLE ${t}`)
    await db.query('SET FOREIGN_KEY_CHECKS = 1')
    const admin = await verifyLogin(db, 'admin', 'admin123')
    cashierId = admin!.id
    customer = await registerCustomer(db, { fullName: 'Order Customer', phone: '9876543210', password: 'orderpass123' })
  })

  afterAll(closeDatabase)

  it('saves a bill with server-side totals and decrements stock', async () => {
    const bun = await createProduct(db, { name: 'Test Bun', category: 'Bread', price: 20, unit: 'pcs', stock: 10 })

    const bill = await createBill(
      db,
      { items: [{ productId: bun.id, quantity: 3 }], discountPercent: 10, taxPercent: 5, paymentMode: 'upi' },
      cashierId,
    )

    expect(bill.billNo).toMatch(/^BK-\d{8}-\d{5}$/)
    expect(bill.subtotal).toBe(60)
    expect(bill.total).toBe(56.7) // 60 - 6 + 2.70
    expect(bill.items).toHaveLength(1)
    expect((await getProduct(db, bun.id)).stock).toBe(7)
  })

  it('rejects a bill that exceeds stock and rolls back', async () => {
    const cake = await createProduct(db, { name: 'Test Cake', category: 'Cakes', price: 500, unit: 'kg', stock: 1 })
    await expect(
      createBill(db, { items: [{ productId: cake.id, quantity: 2 }], discountPercent: 0, taxPercent: 0, paymentMode: 'cash' }, cashierId),
    ).rejects.toThrow(/Only 1 left/)
    expect((await getProduct(db, cake.id)).stock).toBe(1)
  })

  it('saves a desktop customer order without a delivery charge', async () => {
    const loaf = await createProduct(db, { name: 'Order Test Loaf', category: 'Bread', price: 35, unit: 'loaf', stock: 8 })
    const authenticated = await verifyCustomerLogin(db, customer.phone, 'orderpass123')
    expect(authenticated?.id).toBe(customer.id)
    const order = await createOrder(db, {
      deliveryAddress: '12 Baker Street',
      items: [{ productId: loaf.id, quantity: 2 }],
    }, customer)

    expect(order.orderNo).toMatch(/^ORD-\d{6}$/)
    expect(order.subtotal).toBe(70)
    expect(order.deliveryCharge).toBe(0)
    expect(order.total).toBe(70)
    expect(order.fulfillmentMode).toBe('delivery')
    expect(order.paymentMode).toBe('cash')
    expect(order.items).toHaveLength(1)
    expect((await getProduct(db, loaf.id)).stock).toBe(6)
    expect((await listOrders(db))[0].orderNo).toBe(order.orderNo)
    expect((await listCustomerOrders(db, customer.id))[0].orderNo).toBe(order.orderNo)

    const webOrder = await createOrder(db, {
      deliveryAddress: '12 Baker Street',
      items: [{ productId: loaf.id, quantity: 1 }],
    }, customer, 30)
    expect(webOrder.subtotal).toBe(35)
    expect(webOrder.deliveryCharge).toBe(30)
    expect(webOrder.total).toBe(65)

    const otherCustomer = await registerCustomer(db, {
      fullName: 'Another Customer',
      phone: '9876543211',
      password: 'anotherpass123',
    })
    expect(await listCustomerOrders(db, otherCustomer.id)).toHaveLength(0)

    const accepted = await updateOrderStatus(db, order.id, 'accepted')
    expect(accepted.status).toBe('accepted')
    expect((await listCustomerOrders(db, customer.id)).find((item) => item.id === order.id)?.status).toBe('accepted')
  })

  it('rejects customer orders that exceed stock without saving', async () => {
    const bun = await createProduct(db, { name: 'Order Test Bun', category: 'Bread', price: 15, unit: 'pcs', stock: 1 })
    const before = (await listCustomerOrders(db, customer.id)).length
    await expect(createOrder(db, {
      deliveryAddress: '12 Baker Street',
      items: [{ productId: bun.id, quantity: 2 }],
    }, customer)).rejects.toThrow(/Only 1 left/)

    expect((await getProduct(db, bun.id)).stock).toBe(1)
    expect(await listCustomerOrders(db, customer.id)).toHaveLength(before)
  })
  it('lists bills and reports dashboard stats', async () => {
    const bills = await listBills(db, { search: 'BK-' })
    expect(bills.length).toBeGreaterThan(0)
    const stats = await getDashboardStats(db)
    expect(stats.todayBills).toBeGreaterThan(0)
    expect(stats.topProducts[0].name).toBe('Test Bun')
  })
})
