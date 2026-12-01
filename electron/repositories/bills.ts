import type { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise'
import type { Bill, BillFilter, BillItem, CreateBillInput, PaymentMode } from '../../src/types'
import { calculateBillTotals, formatBillNo, round2 } from '../../src/utils/helpers'

interface BillRow extends RowDataPacket {
  id: number
  bill_no: string
  customer_name: string | null
  customer_phone: string | null
  subtotal: number
  discount_percent: number
  discount_amount: number
  tax_percent: number
  tax_amount: number
  total: number
  payment_mode: PaymentMode
  cashier_name: string
  created_at: string
}

const BILL_SELECT = `
  SELECT b.*, u.full_name AS cashier_name
  FROM bills b JOIN users u ON u.id = b.cashier_id`

export const toBill = (r: BillRow): Bill => ({
  id: r.id,
  billNo: r.bill_no,
  customerName: r.customer_name,
  customerPhone: r.customer_phone,
  subtotal: r.subtotal,
  discountPercent: r.discount_percent,
  discountAmount: r.discount_amount,
  taxPercent: r.tax_percent,
  taxAmount: r.tax_amount,
  total: r.total,
  paymentMode: r.payment_mode,
  cashierName: r.cashier_name,
  createdAt: r.created_at,
})

/**
 * Saves a bill in one transaction. Prices and stock are read from the DB
 * (locked FOR UPDATE), so the renderer can never dictate what a customer pays.
 */
export async function createBill(db: Pool, input: CreateBillInput, cashierId: number): Promise<Bill> {
  const conn = await db.getConnection()
  try {
    await conn.beginTransaction()

    const ids = [...new Set(input.items.map((i) => i.productId))]
    const [products] = await conn.query<RowDataPacket[]>(
      'SELECT id, name, price, stock FROM products WHERE id IN (?) AND is_active = 1 FOR UPDATE',
      [ids],
    )
    const byId = new Map(products.map((p) => [p.id as number, p]))

    // Merge duplicate lines for the same product.
    const qty = new Map<number, number>()
    for (const i of input.items) qty.set(i.productId, (qty.get(i.productId) ?? 0) + i.quantity)

    const lines = [...qty].map(([productId, quantity]) => {
      const p = byId.get(productId)
      if (!p) throw new Error(`Product #${productId} is not available`)
      if (p.stock < quantity) throw new Error(`Only ${p.stock} left of ${p.name}`)
      return { productId, productName: p.name as string, unitPrice: p.price as number, quantity }
    })

    const totals = calculateBillTotals(lines, input.discountPercent, input.taxPercent)

    const [res] = await conn.query<ResultSetHeader>(
      `INSERT INTO bills (customer_name, customer_phone, subtotal, discount_percent, discount_amount,
        tax_percent, tax_amount, total, payment_mode, cashier_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.customerName?.trim() || null,
        input.customerPhone?.trim() || null,
        totals.subtotal,
        input.discountPercent,
        totals.discountAmount,
        input.taxPercent,
        totals.taxAmount,
        totals.total,
        input.paymentMode,
        cashierId,
      ],
    )
    const billId = res.insertId
    await conn.query('UPDATE bills SET bill_no = ? WHERE id = ?', [formatBillNo(billId), billId])

    await conn.query(
      'INSERT INTO bill_items (bill_id, product_id, product_name, unit_price, quantity, line_total) VALUES ?',
      [lines.map((l) => [billId, l.productId, l.productName, l.unitPrice, l.quantity, round2(l.unitPrice * l.quantity)])],
    )
    for (const l of lines) {
      await conn.query('UPDATE products SET stock = stock - ? WHERE id = ?', [l.quantity, l.productId])
    }

    await conn.commit()
    return getBill(db, billId)
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

export async function updateBill(db: Pool, id: number, input: CreateBillInput): Promise<Bill> {
  const conn = await db.getConnection()
  try {
    await conn.beginTransaction()

    const [billRows] = await conn.query<RowDataPacket[]>(
      'SELECT id FROM bills WHERE id = ? FOR UPDATE',
      [id],
    )
    if (!billRows[0]) throw new Error('Bill not found')

    const [oldItems] = await conn.query<RowDataPacket[]>(
      'SELECT product_id, product_name, unit_price, quantity FROM bill_items WHERE bill_id = ? ORDER BY id',
      [id],
    )
    const oldQuantities = new Map<number, number>()
    const oldItemsByProduct = new Map<number, { productName: string; unitPrice: number }>()
    for (const item of oldItems) {
      const productId = Number(item.product_id)
      oldQuantities.set(productId, (oldQuantities.get(productId) ?? 0) + Number(item.quantity))
      if (!oldItemsByProduct.has(productId)) {
        oldItemsByProduct.set(productId, {
          productName: item.product_name as string,
          unitPrice: Number(item.unit_price),
        })
      }
    }

    const quantities = new Map<number, number>()
    for (const item of input.items) {
      quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity)
    }
    const ids = [...new Set([...oldQuantities.keys(), ...quantities.keys()])].sort((a, b) => a - b)
    const [products] = await conn.query<RowDataPacket[]>(
      'SELECT id, name, price, stock, is_active FROM products WHERE id IN (?) ORDER BY id FOR UPDATE',
      [ids],
    )
    const productsById = new Map(products.map((product) => [Number(product.id), product]))

    const lines = [...quantities].map(([productId, quantity]) => {
      const product = productsById.get(productId)
      if (!product) throw new Error(`Product #${productId} is not available`)
      const oldQuantity = oldQuantities.get(productId) ?? 0
      if (!product.is_active && (oldQuantity === 0 || quantity > oldQuantity)) {
        throw new Error(`Product #${productId} is not available`)
      }
      if (Number(product.stock) + oldQuantity < quantity) {
        throw new Error(`Only ${Number(product.stock) + oldQuantity} left of ${product.name}`)
      }
      const oldItem = oldItemsByProduct.get(productId)
      return {
        productId,
        productName: oldItem?.productName ?? (product.name as string),
        unitPrice: oldItem?.unitPrice ?? Number(product.price),
        quantity,
      }
    })
    const totals = calculateBillTotals(lines, input.discountPercent, input.taxPercent)

    await conn.query(
      `UPDATE bills SET customer_name = ?, customer_phone = ?, subtotal = ?, discount_percent = ?,
        discount_amount = ?, tax_percent = ?, tax_amount = ?, total = ?, payment_mode = ?
       WHERE id = ?`,
      [
        input.customerName?.trim() || null,
        input.customerPhone?.trim() || null,
        totals.subtotal,
        input.discountPercent,
        totals.discountAmount,
        input.taxPercent,
        totals.taxAmount,
        totals.total,
        input.paymentMode,
        id,
      ],
    )
    await conn.query('DELETE FROM bill_items WHERE bill_id = ?', [id])
    await conn.query(
      'INSERT INTO bill_items (bill_id, product_id, product_name, unit_price, quantity, line_total) VALUES ?',
      [lines.map((line) => [id, line.productId, line.productName, line.unitPrice, line.quantity, round2(line.unitPrice * line.quantity)])],
    )
    for (const productId of ids) {
      const stockChange = (oldQuantities.get(productId) ?? 0) - (quantities.get(productId) ?? 0)
      if (stockChange !== 0) {
        await conn.query('UPDATE products SET stock = stock + ? WHERE id = ?', [stockChange, productId])
      }
    }

    await conn.commit()
    return getBill(db, id)
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

export async function getBill(db: Pool, id: number): Promise<Bill> {
  const [rows] = await db.query<BillRow[]>(`${BILL_SELECT} WHERE b.id = ?`, [id])
  if (!rows[0]) throw new Error('Bill not found')
  const [items] = await db.query<RowDataPacket[]>(
    'SELECT product_id, product_name, unit_price, quantity, line_total FROM bill_items WHERE bill_id = ? ORDER BY id',
    [id],
  )
  return {
    ...toBill(rows[0]),
    items: items.map(
      (i): BillItem => ({
        productId: i.product_id,
        productName: i.product_name,
        unitPrice: i.unit_price,
        quantity: i.quantity,
        lineTotal: i.line_total,
      }),
    ),
  }
}

export async function listBills(db: Pool, filter: BillFilter = {}): Promise<Bill[]> {
  const where: string[] = []
  const params: unknown[] = []
  if (filter.search?.trim()) {
    const like = `%${filter.search.trim()}%`
    where.push('(b.bill_no LIKE ? OR b.customer_name LIKE ? OR b.customer_phone LIKE ?)')
    params.push(like, like, like)
  }
  if (filter.from) {
    where.push('b.created_at >= ?')
    params.push(`${filter.from} 00:00:00`)
  }
  if (filter.to) {
    where.push('b.created_at <= ?')
    params.push(`${filter.to} 23:59:59`)
  }
  const limit = Math.min(Math.max(Number(filter.limit) || 200, 1), 1000)
  params.push(limit)
  const [rows] = await db.query<BillRow[]>(
    `${BILL_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY b.id DESC LIMIT ?`,
    params,
  )
  return rows.map(toBill)
}
