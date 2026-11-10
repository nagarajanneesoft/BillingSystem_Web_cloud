import type { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise'
import type { CreateOrderInput, Customer, FulfillmentMode, OrderItem, OrderPaymentMode, OrderStatus, StoreOrder } from '../../src/types'
import { calculateBillTotals, calculateDeliveryOrderTotal, round2 } from '../../src/utils/helpers'

interface OrderRow extends RowDataPacket {
  id: number
  customer_id: number | null
  order_no: string
  customer_name: string
  customer_phone: string
  fulfillment_mode: FulfillmentMode
  delivery_address: string | null
  payment_mode: OrderPaymentMode
  subtotal: number
  delivery_charge: number
  total: number
  status: OrderStatus
  created_at: string
}

function toOrder(row: OrderRow, items: OrderItem[] = []): StoreOrder {
  return {
    id: row.id,
    orderNo: row.order_no,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    fulfillmentMode: row.fulfillment_mode,
    deliveryAddress: row.delivery_address,
    paymentMode: row.payment_mode,
    subtotal: row.subtotal,
    deliveryCharge: row.delivery_charge,
    total: row.total,
    status: row.status,
    createdAt: row.created_at,
    items,
  }
}

function toOrderItems(items: RowDataPacket[]): OrderItem[] {
  return items.map((item): OrderItem => ({
    productId: item.product_id,
    productName: item.product_name,
    unitPrice: item.unit_price,
    quantity: item.quantity,
    lineTotal: item.line_total,
  }))
}

export async function createOrder(db: Pool, input: CreateOrderInput, customer: Customer, deliveryCharge = 0): Promise<StoreOrder> {
  const conn = await db.getConnection()
  try {
    await conn.beginTransaction()

    const quantities = new Map<number, number>()
    for (const item of input.items) quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity)
    const ids = [...quantities.keys()]
    const [products] = await conn.query<RowDataPacket[]>(
      'SELECT id, name, price, stock FROM products WHERE id IN (?) AND is_active = 1 FOR UPDATE',
      [ids],
    )
    const byId = new Map(products.map((product) => [product.id as number, product]))
    const lines = [...quantities].map(([productId, quantity]) => {
      const product = byId.get(productId)
      if (!product) throw new Error(`Product #${productId} is not available`)
      if (product.stock < quantity) throw new Error(`Only ${product.stock} left of ${product.name}`)
      return { productId, productName: product.name as string, unitPrice: product.price as number, quantity }
    })
    const totals = calculateBillTotals(lines, 0, 0)
    const total = calculateDeliveryOrderTotal(totals.subtotal, deliveryCharge)

    const [result] = await conn.query<ResultSetHeader>(
      `INSERT INTO orders (customer_id, customer_name, customer_phone, fulfillment_mode, delivery_address,
        payment_mode, subtotal, delivery_charge, total)
       VALUES (?, ?, ?, 'delivery', ?, 'cash', ?, ?, ?)`,
      [customer.id, customer.fullName, customer.phone, input.deliveryAddress.trim(), totals.subtotal, deliveryCharge, total],
    )
    const orderId = result.insertId
    const orderNo = `ORD-${String(orderId).padStart(6, '0')}`
    await conn.query('UPDATE orders SET order_no = ? WHERE id = ?', [orderNo, orderId])
    await conn.query(
      'INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity, line_total) VALUES ?',
      [lines.map((line) => [orderId, line.productId, line.productName, line.unitPrice, line.quantity, round2(line.unitPrice * line.quantity)])],
    )
    for (const line of lines) {
      await conn.query('UPDATE products SET stock = stock - ? WHERE id = ?', [line.quantity, line.productId])
    }

    const [orderRows] = await conn.query<OrderRow[]>('SELECT * FROM orders WHERE id = ?', [orderId])
    if (!orderRows[0]) throw new Error('Order could not be loaded before commit')
    const [savedItems] = await conn.query<RowDataPacket[]>(
      'SELECT product_id, product_name, unit_price, quantity, line_total FROM order_items WHERE order_id = ? ORDER BY id',
      [orderId],
    )
    const createdOrder = toOrder(orderRows[0], toOrderItems(savedItems))

    await conn.commit()
    return createdOrder
  } catch (error) {
    await conn.rollback()
    throw error
  } finally {
    conn.release()
  }
}

async function getOrders(db: Pool, rows: OrderRow[]): Promise<StoreOrder[]> {
  if (!rows.length) return []
  const ids = rows.map((row) => row.id)
  const [items] = await db.query<RowDataPacket[]>(
    'SELECT order_id, product_id, product_name, unit_price, quantity, line_total FROM order_items WHERE order_id IN (?) ORDER BY id',
    [ids],
  )
  const byOrderId = new Map<number, OrderItem[]>()
  for (const item of items) {
    const orderItems = byOrderId.get(item.order_id) ?? []
    orderItems.push(...toOrderItems([item]))
    byOrderId.set(item.order_id, orderItems)
  }
  return rows.map((row) => toOrder(row, byOrderId.get(row.id) ?? []))
}

export async function getOrder(db: Pool, id: number): Promise<StoreOrder> {
  const [rows] = await db.query<OrderRow[]>('SELECT * FROM orders WHERE id = ?', [id])
  if (!rows[0]) throw new Error('Order not found')
  return (await getOrders(db, rows))[0]
}

export async function listOrders(db: Pool): Promise<StoreOrder[]> {
  const [rows] = await db.query<OrderRow[]>('SELECT * FROM orders ORDER BY id DESC LIMIT 500')
  return getOrders(db, rows)
}

export async function listCustomerOrders(db: Pool, customerId: number): Promise<StoreOrder[]> {
  const [rows] = await db.query<OrderRow[]>(
    'SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 500',
    [customerId],
  )
  return getOrders(db, rows)
}

export async function updateOrderStatus(db: Pool, id: number, status: OrderStatus): Promise<StoreOrder> {
  const [result] = await db.query<ResultSetHeader>('UPDATE orders SET status = ? WHERE id = ?', [status, id])
  if (result.affectedRows === 0) {
    const [rows] = await db.query<RowDataPacket[]>('SELECT id FROM orders WHERE id = ?', [id])
    if (!rows.length) throw new Error('Order not found')
  }
  return getOrder(db, id)
}
