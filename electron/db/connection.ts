import mysql from 'mysql2/promise'
import bcrypt from 'bcryptjs'
import { createLogger } from '../../src/utils/logger'
import { SCHEMA_STATEMENTS, SEED_PRODUCTS } from './schema'

const log = createLogger('db')

export interface DbConfig {
  host: string
  port: number
  user: string
  password: string
  database: string
  ssl?: mysql.SslOptions
}

export function configFromEnv(database = process.env.MYSQL_DATABASE ?? 'bakery_billing'): DbConfig {
  return {
    host: process.env.MYSQL_HOST ?? 'localhost',
    port: Number(process.env.MYSQL_PORT ?? 3306),
    user: process.env.MYSQL_USER ?? 'root',
    password: process.env.MYSQL_PASSWORD ?? '',
    database,
    // Cloud MySQL (Railway public URL, TiDB Cloud, Aiven…) usually needs SSL: set MYSQL_SSL=true
    ssl: process.env.MYSQL_SSL === 'true'
      ? { minVersion: 'TLSv1.2', rejectUnauthorized: process.env.MYSQL_SSL_REJECT_UNAUTHORIZED !== 'false' }
      : undefined,
  }
}

let pool: mysql.Pool | null = null

/** Creates the database if needed, applies the schema and seeds first-run data. */
export async function initDatabase(config: DbConfig = configFromEnv()): Promise<mysql.Pool> {
  if (!/^[A-Za-z0-9_]+$/.test(config.database)) {
    throw new Error(`Invalid database name: ${config.database}`)
  }

  const { database, ...serverConfig } = config
  const bootstrap = await mysql.createConnection(serverConfig)
  try {
    await bootstrap.query(`CREATE DATABASE IF NOT EXISTS \`${database}\``)
  } catch (error) {
    // Hosted databases often give a user that cannot create databases; the DB already exists there.
    log.warn(`Could not run CREATE DATABASE (continuing with existing "${database}")`, error)
  } finally {
    await bootstrap.end()
  }

  pool = mysql.createPool({
    ...config,
    connectionLimit: Number(process.env.MYSQL_POOL_LIMIT ?? 10), // use 2 on Vercel
    decimalNumbers: true,
    dateStrings: true,
  })

  for (const sql of SCHEMA_STATEMENTS) await pool.query(sql)
  await migrateOrders(pool)
  await seedDefaults(pool)
  log.info(`Connected to MySQL database "${database}"`)
  return pool
}

async function migrateOrders(db: mysql.Pool) {
  const [deliveryChargeColumns] = await db.query<mysql.RowDataPacket[]>(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'delivery_charge'`,
  )
  if (deliveryChargeColumns.length === 0) {
    await db.query('ALTER TABLE orders ADD COLUMN delivery_charge DECIMAL(10, 2) NOT NULL DEFAULT 0 AFTER subtotal')
  }

  const [columns] = await db.query<mysql.RowDataPacket[]>(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'customer_id'`,
  )
  if (columns.length === 0) {
    await db.query('ALTER TABLE orders ADD COLUMN customer_id INT NULL AFTER order_no')
  }

  const [statusColumns] = await db.query<mysql.RowDataPacket[]>(
    `SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'status'`,
  )
  const statusType = String(statusColumns[0]?.COLUMN_TYPE ?? '')
  if (!statusType.includes("'out_for_delivery'")) {
    await db.query(
      "ALTER TABLE orders MODIFY status ENUM('pending', 'accepted', 'out_for_delivery', 'delivered') NOT NULL DEFAULT 'pending'",
    )
  }

  const [constraints] = await db.query<mysql.RowDataPacket[]>(
    `SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'customer_id'
       AND REFERENCED_TABLE_NAME = 'customers'`,
  )
  if (constraints.length === 0) {
    try {
      await db.query(
        'ALTER TABLE orders ADD CONSTRAINT fk_orders_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL',
      )
    } catch (error) {
      // Some MySQL-compatible hosts (e.g. TiDB) report foreign keys differently; the key already exists from CREATE TABLE.
      log.warn('Skipped adding fk_orders_customer', error)
    }
  }
}

async function seedDefaults(db: mysql.Pool) {
  const [users] = await db.query<mysql.RowDataPacket[]>('SELECT COUNT(*) AS n FROM users')
  if (users[0].n === 0) {
    const hash = await bcrypt.hash('admin123', 10)
    await db.query(
      'INSERT INTO users (username, password_hash, full_name, role) VALUES (?, ?, ?, ?), (?, ?, ?, ?)',
      ['admin', hash, 'Administrator', 'admin', 'cashier', await bcrypt.hash('cashier123', 10), 'Counter Cashier', 'cashier'],
    )
    log.warn('Seeded default users admin/admin123 and cashier/cashier123 — change these passwords')
  }

  const [products] = await db.query<mysql.RowDataPacket[]>('SELECT COUNT(*) AS n FROM products')
  if (products[0].n === 0) {
    await db.query('INSERT INTO products (name, category, price, unit, stock) VALUES ?', [SEED_PRODUCTS])
    log.info(`Seeded ${SEED_PRODUCTS.length} sample products`)
  }
}

export function getPool(): mysql.Pool {
  if (!pool) throw new Error('Database not initialised')
  return pool
}

export async function closeDatabase() {
  await pool?.end()
  pool = null
}
