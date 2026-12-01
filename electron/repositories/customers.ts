import bcrypt from 'bcryptjs'
import type { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise'
import type { Customer, CustomerRegistration } from '../../src/types'

interface CustomerRow extends RowDataPacket {
  id: number
  full_name: string
  phone: string
}

interface CustomerAuthRow extends CustomerRow {
  password_hash: string
}

const toCustomer = (row: CustomerRow): Customer => ({
  id: row.id,
  fullName: row.full_name,
  phone: row.phone,
})

export async function registerCustomer(db: Pool, input: CustomerRegistration): Promise<Customer> {
  const passwordHash = await bcrypt.hash(input.password, 10)
  try {
    const [result] = await db.query<ResultSetHeader>(
      'INSERT INTO customers (full_name, phone, password_hash) VALUES (?, ?, ?)',
      [input.fullName.trim(), input.phone.trim(), passwordHash],
    )
    return { id: result.insertId, fullName: input.fullName.trim(), phone: input.phone.trim() }
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ER_DUP_ENTRY')
      throw new Error('An account already exists for this mobile number')
    throw error
  }
}

export async function verifyCustomerLogin(db: Pool, phone: string, password: string): Promise<Customer | null> {
  const [rows] = await db.query<CustomerAuthRow[]>(
    'SELECT id, full_name, phone, password_hash FROM customers WHERE phone = ?',
    [phone.trim()],
  )
  const customer = rows[0]
  if (!customer || !(await bcrypt.compare(password, customer.password_hash))) return null
  return toCustomer(customer)
}

export async function findCustomerByPhone(db: Pool, phone: string): Promise<Customer | null> {
  const [rows] = await db.query<CustomerRow[]>(
    'SELECT id, full_name, phone FROM customers WHERE phone = ?',
    [phone.trim()],
  )
  return rows[0] ? toCustomer(rows[0]) : null
}

