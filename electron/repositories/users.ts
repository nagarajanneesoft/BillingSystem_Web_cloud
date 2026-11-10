import type { Pool, RowDataPacket } from 'mysql2/promise'
import bcrypt from 'bcryptjs'
import type { Role, User } from '../../src/types'

interface UserRow extends RowDataPacket {
  id: number
  username: string
  password_hash: string
  full_name: string
  role: Role
}

export async function verifyLogin(db: Pool, username: string, password: string): Promise<User | null> {
  const [rows] = await db.query<UserRow[]>('SELECT * FROM users WHERE username = ?', [username.trim()])
  const row = rows[0]
  if (!row || !(await bcrypt.compare(password, row.password_hash))) return null
  return { id: row.id, username: row.username, fullName: row.full_name, role: row.role }
}
