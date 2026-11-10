import type { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise'
import type { Product, ProductInput } from '../../src/types'

interface ProductRow extends RowDataPacket {
  id: number
  name: string
  category: string
  price: number
  unit: string
  stock: number
  is_active: number
}

const toProduct = (r: ProductRow): Product => ({
  id: r.id,
  name: r.name,
  category: r.category,
  price: r.price,
  unit: r.unit,
  stock: r.stock,
  isActive: r.is_active === 1,
})

export async function listProducts(
  db: Pool,
  opts: { search?: string; includeInactive?: boolean } = {},
): Promise<Product[]> {
  const where: string[] = []
  const params: unknown[] = []
  if (!opts.includeInactive) where.push('is_active = 1')
  if (opts.search?.trim()) {
    where.push('(name LIKE ? OR category LIKE ?)')
    const like = `%${opts.search.trim()}%`
    params.push(like, like)
  }
  const sql = `SELECT * FROM products ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY category, name`
  const [rows] = await db.query<ProductRow[]>(sql, params)
  return rows.map(toProduct)
}

export async function getProduct(db: Pool, id: number): Promise<Product> {
  const [rows] = await db.query<ProductRow[]>('SELECT * FROM products WHERE id = ?', [id])
  if (!rows[0]) throw new Error('Product not found')
  return toProduct(rows[0])
}

export async function createProduct(db: Pool, p: ProductInput): Promise<Product> {
  const [res] = await db.query<ResultSetHeader>(
    'INSERT INTO products (name, category, price, unit, stock) VALUES (?, ?, ?, ?, ?)',
    [p.name.trim(), p.category.trim(), p.price, p.unit.trim(), p.stock],
  )
  return getProduct(db, res.insertId)
}

export async function updateProduct(db: Pool, id: number, p: ProductInput): Promise<Product> {
  const [res] = await db.query<ResultSetHeader>(
    'UPDATE products SET name = ?, category = ?, price = ?, unit = ?, stock = ?, is_active = 1 WHERE id = ?',
    [p.name.trim(), p.category.trim(), p.price, p.unit.trim(), p.stock, id],
  )
  if (res.affectedRows === 0) throw new Error('Product not found')
  return getProduct(db, id)
}

/** Soft delete: past bills keep referencing the product. */
export async function deactivateProduct(db: Pool, id: number): Promise<void> {
  await db.query('UPDATE products SET is_active = 0 WHERE id = ?', [id])
}
