import type { Pool, RowDataPacket } from 'mysql2/promise'
import type { DashboardStats } from '../../src/types'
import { listBills } from './bills'

export async function getDashboardStats(db: Pool): Promise<DashboardStats> {
  const [[today]] = await db.query<RowDataPacket[]>(
    'SELECT COALESCE(SUM(total), 0) AS sales, COUNT(*) AS bills FROM bills WHERE created_at >= CURDATE()',
  )
  const [[month]] = await db.query<RowDataPacket[]>(
    `SELECT COALESCE(SUM(total), 0) AS sales FROM bills
     WHERE created_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')`,
  )
  const [top] = await db.query<RowDataPacket[]>(
    `SELECT bi.product_name AS name, SUM(bi.quantity) AS quantity, SUM(bi.line_total) AS revenue
     FROM bill_items bi JOIN bills b ON b.id = bi.bill_id
     WHERE b.created_at >= CURDATE() - INTERVAL 6 DAY
     GROUP BY bi.product_name ORDER BY quantity DESC LIMIT 5`,
  )
  const [lowStock] = await db.query<RowDataPacket[]>(
    'SELECT id, name, stock, unit FROM products WHERE is_active = 1 AND stock <= 10 ORDER BY stock LIMIT 10',
  )

  return {
    todaySales: Number(today.sales),
    todayBills: Number(today.bills),
    monthSales: Number(month.sales),
    topProducts: top.map((t) => ({ name: t.name, quantity: Number(t.quantity), revenue: Number(t.revenue) })),
    lowStock: lowStock.map((p) => ({ id: p.id, name: p.name, stock: p.stock, unit: p.unit })),
    recentBills: await listBills(db, { limit: 5 }),
  }
}
