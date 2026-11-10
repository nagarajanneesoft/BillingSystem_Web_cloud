import { describe, expect, it } from 'vitest'
import { calculateBillTotals, calculateDeliveryOrderTotal, DELIVERY_CHARGE, formatBillNo, round2, toDateKey } from '../../src/utils/helpers'

describe('round2', () => {
  it('rounds half-up to two decimals', () => {
    expect(round2(1.005)).toBe(1.01)
    expect(round2(2.344)).toBe(2.34)
  })
})

describe('calculateBillTotals', () => {
  const lines = [
    { unitPrice: 45, quantity: 2 }, // 90
    { unitPrice: 60, quantity: 1 }, // 60
  ]

  it('returns zeros for an empty bill', () => {
    expect(calculateBillTotals([], 10, 5)).toEqual({ subtotal: 0, discountAmount: 0, taxAmount: 0, total: 0 })
  })

  it('applies tax on the discounted subtotal', () => {
    // 150 - 10% = 135, + 5% GST = 6.75 → 141.75
    expect(calculateBillTotals(lines, 10, 5)).toEqual({
      subtotal: 150,
      discountAmount: 15,
      taxAmount: 6.75,
      total: 141.75,
    })
  })

  it('handles no discount and no tax', () => {
    expect(calculateBillTotals(lines, 0, 0).total).toBe(150)
  })

  it('avoids floating point drift', () => {
    const t = calculateBillTotals([{ unitPrice: 0.1, quantity: 3 }], 0, 0)
    expect(t.subtotal).toBe(0.3)
  })
})

describe('delivery charges', () => {
  it('adds the fixed Rs 30 delivery charge to a customer order total', () => {
    expect(DELIVERY_CHARGE).toBe(30)
    expect(calculateDeliveryOrderTotal(70)).toBe(100)
    expect(calculateDeliveryOrderTotal(0.1)).toBe(30.1)
    expect(calculateDeliveryOrderTotal(70, 0)).toBe(70)
  })
})

describe('bill numbers', () => {
  it('formats date keys and pads ids', () => {
    const d = new Date(2026, 0, 7)
    expect(toDateKey(d)).toBe('20260107')
    expect(formatBillNo(42, d)).toBe('BK-20260107-00042')
  })
})
