import { describe, expect, it } from 'vitest'
import { isValidPhone, validateBillInput, validateCustomerLogin, validateCustomerOtpSend, validateCustomerOtpVerify, validateCustomerRegistration, validateLogin, validateOrderInput, validateOrderStatus, validateProductInput } from '../../src/utils/validators'

describe('validateLogin', () => {
  it('requires both fields', () => {
    expect(validateLogin('', '').errors).toHaveLength(2)
    expect(validateLogin('admin', 'x').valid).toBe(true)
  })
})

describe('isValidPhone', () => {
  it('accepts 10-digit Indian mobile numbers', () => {
    expect(isValidPhone('9876543210')).toBe(true)
    expect(isValidPhone('12345')).toBe(false)
    expect(isValidPhone('1234567890')).toBe(false)
  })
})

describe('validateProductInput', () => {
  const good = { name: 'Bun', category: 'Bread', price: 10, unit: 'pcs', stock: 5 }

  it('accepts a valid product', () => {
    expect(validateProductInput(good).valid).toBe(true)
  })

  it('rejects zero price and fractional stock', () => {
    const r = validateProductInput({ ...good, price: 0, stock: 1.5 })
    expect(r.valid).toBe(false)
    expect(r.errors).toEqual(['Price must be greater than 0', 'Stock must be a whole number of 0 or more'])
  })
})

describe('validateBillInput', () => {
  const good = {
    items: [{ productId: 1, quantity: 2 }],
    discountPercent: 0,
    taxPercent: 5,
    paymentMode: 'cash' as const,
  }

  it('accepts a valid bill', () => {
    expect(validateBillInput(good).valid).toBe(true)
  })

  it('rejects an empty cart', () => {
    expect(validateBillInput({ ...good, items: [] }).errors).toContain('Add at least one item to the bill')
  })

  it('rejects malformed bill payloads and unsafe item IDs without throwing', () => {
    expect(() => validateBillInput(null as never)).not.toThrow()
    expect(validateBillInput(null as never).valid).toBe(false)
    expect(validateBillInput({ ...good, items: [null as never] }).valid).toBe(false)
    expect(validateBillInput({
      ...good,
      items: [{ productId: Number.MAX_SAFE_INTEGER + 1, quantity: 1 }],
    }).valid).toBe(false)
    expect(validateBillInput({ ...good, customerName: 42 as never }).valid).toBe(false)
    expect(validateBillInput({ ...good, items: Array.from({ length: 51 }, () => good.items[0]) }).valid).toBe(false)
  })

  it('rejects out-of-range percentages and bad quantities', () => {
    const r = validateBillInput({ ...good, discountPercent: 120, items: [{ productId: 1, quantity: 0 }] })
    expect(r.errors).toHaveLength(2)
  })

  it('rejects an unknown payment mode', () => {
    expect(validateBillInput({ ...good, paymentMode: 'cheque' as never }).valid).toBe(false)
  })
})

describe('validateCustomerRegistration', () => {
  const valid = { fullName: 'Ananya Kumar', phone: '9876543210', password: 'bakerypass123' }

  it('accepts a valid mobile account', () => {
    expect(validateCustomerRegistration(valid).valid).toBe(true)
  })

  it('requires a valid phone, name, and strong password', () => {
    const result = validateCustomerRegistration({ ...valid, phone: '123', fullName: '', password: 'short' })
    expect(result.errors).toContain('Name is required')
    expect(result.errors).toContain('Enter a valid 10-digit mobile number')
    expect(result.errors).toContain('Password must be at least 8 characters')
  })
})

describe('validateCustomerLogin', () => {
  it('validates mobile and password', () => {
    expect(validateCustomerLogin({ phone: '9876543210', password: 'secret' }).valid).toBe(true)
    expect(validateCustomerLogin(null).valid).toBe(false)
  })
})

describe('customer OTP validation', () => {
  it('requires an Indian mobile number and exactly six OTP digits', () => {
    expect(validateCustomerOtpSend({ phone: '9876543210' }).valid).toBe(true)
    expect(validateCustomerOtpSend({ phone: '1234567890' }).valid).toBe(false)
    expect(validateCustomerOtpVerify({ phone: '9876543210', otp: '012345' }).valid).toBe(true)
    expect(validateCustomerOtpVerify({ phone: '9876543210', otp: '12ab56' }).valid).toBe(false)
    expect(validateCustomerOtpVerify({ phone: '9876543210', otp: '12345' }).valid).toBe(false)
  })
})

describe('validateOrderInput', () => {
  const goodOrder = { deliveryAddress: '12 Baker Street, Chennai', items: [{ productId: 1, quantity: 2 }] }

  it('accepts a delivery order', () => {
    expect(validateOrderInput(goodOrder).valid).toBe(true)
  })

  it('requires a delivery address and valid item quantities', () => {
    const result = validateOrderInput({ deliveryAddress: '', items: [{ productId: 1, quantity: 0 }] })
    expect(result.errors).toContain('Delivery address is required')
    expect(result.errors).toContain('Every item needs a valid product and a quantity of at least 1')
  })

  it('rejects malformed order data without throwing', () => {
    expect(() => validateOrderInput(null as never)).not.toThrow()
    expect(validateOrderInput(null as never).valid).toBe(false)
  })
})

describe('validateOrderStatus', () => {
  it('accepts only supported manual order statuses', () => {
    expect(validateOrderStatus('accepted')).toBe(true)
    expect(validateOrderStatus('out_for_delivery')).toBe(true)
    expect(validateOrderStatus('cancelled')).toBe(false)
  })
})