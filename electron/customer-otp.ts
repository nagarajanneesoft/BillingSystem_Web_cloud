import type { Pool, ResultSetHeader } from 'mysql2/promise'
import { createLogger } from '../src/utils/logger'
import type { Customer } from '../src/types'
import * as customers from './repositories/customers'
import { Msg91ConfigurationError, sendOtp, verifyOtp } from './msg91'

const log = createLogger('customer-otp')

export class CustomerOtpError extends Error {}

async function reserveOtpRequest(db: Pool, phone: string) {
  await db.query('INSERT IGNORE INTO customer_otp_limits (phone) VALUES (?)', [phone])
  const [result] = await db.query<ResultSetHeader>(
    `UPDATE customer_otp_limits
     SET request_count = IF(
           window_started_at IS NULL OR window_started_at < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 1 HOUR),
           1,
           request_count + 1
         ),
         window_started_at = IF(
           window_started_at IS NULL OR window_started_at < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 1 HOUR),
           CURRENT_TIMESTAMP,
           window_started_at
         ),
         last_requested_at = CURRENT_TIMESTAMP
     WHERE phone = ?
       AND (last_requested_at IS NULL OR last_requested_at < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 60 SECOND))
       AND (
         window_started_at IS NULL
         OR window_started_at < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 1 HOUR)
         OR request_count < 5
       )`,
    [phone],
  )

  if (result.affectedRows !== 1) {
    throw new CustomerOtpError('Please wait before requesting another OTP.')
  }
}

export async function requestCustomerOtp(db: Pool, phone: string): Promise<void> {
  const customer = await customers.findCustomerByPhone(db, phone)
  if (!customer) return

  await reserveOtpRequest(db, phone)
  try {
    await sendOtp(phone)
  } catch (error) {
    if (error instanceof Msg91ConfigurationError) throw new CustomerOtpError(error.message)
    log.error('MSG91 could not send a customer OTP', error)
    throw new CustomerOtpError('Could not send OTP. Check the SMS provider settings and try again.')
  }
}

export async function loginCustomerWithOtp(db: Pool, phone: string, otp: string): Promise<Customer | null> {
  const customer = await customers.findCustomerByPhone(db, phone)
  if (!customer) return null

  try {
    return await verifyOtp(phone, otp) ? customer : null
  } catch (error) {
    if (error instanceof Msg91ConfigurationError) throw new CustomerOtpError(error.message)
    log.error('MSG91 could not verify a customer OTP', error)
    throw new CustomerOtpError('Could not verify OTP. Check the SMS provider settings and try again.')
  }
}