import type { BillTotals } from '../types'

export const DELIVERY_CHARGE = 30

export function calculateDeliveryOrderTotal(subtotal: number, deliveryCharge = DELIVERY_CHARGE): number {
  return round2(subtotal + deliveryCharge)
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

/**
 * Single source of truth for bill math, shared by the renderer (live preview)
 * and the main process (authoritative totals saved to MySQL).
 * Discount is applied to the subtotal first; tax is charged on the discounted amount.
 */
export function calculateBillTotals(
  lines: { unitPrice: number; quantity: number }[],
  discountPercent: number,
  taxPercent: number,
): BillTotals {
  const subtotal = round2(lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0))
  const discountAmount = round2((subtotal * discountPercent) / 100)
  const taxAmount = round2(((subtotal - discountAmount) * taxPercent) / 100)
  const total = round2(subtotal - discountAmount + taxAmount)
  return { subtotal, discountAmount, taxAmount, total }
}

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })

export function formatCurrency(value: number): string {
  return currency.format(value)
}

export function formatDateTime(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value.replace(' ', 'T')) : value
  return date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
}

/** YYYYMMDD in local time, used for bill numbers. */
export function toDateKey(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
}

export function formatBillNo(id: number, date: Date = new Date()): string {
  return `BK-${toDateKey(date)}-${String(id).padStart(5, '0')}`
}
