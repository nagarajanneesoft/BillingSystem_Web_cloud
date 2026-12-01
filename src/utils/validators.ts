import type { CreateBillInput, CreateOrderInput, CustomerRegistration, OrderStatus, PaymentMode, ProductInput } from '../types'

export interface ValidationResult {
  valid: boolean
  errors: string[]
}

const PAYMENT_MODES: PaymentMode[] = ['cash', 'card', 'upi']
const result = (errors: string[]): ValidationResult => ({ valid: errors.length === 0, errors })
const isPercent = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100

export function isValidPhone(phone: string): boolean {
  return typeof phone === 'string' && /^[6-9]\d{9}$/.test(phone.trim())
}

export function validateLogin(username: string, password: string): ValidationResult {
  const errors: string[] = []
  if (!username?.trim()) errors.push('Username is required')
  if (!password) errors.push('Password is required')
  return result(errors)
}

export function validateCustomerRegistration(input: Partial<CustomerRegistration>): ValidationResult {
  if (!input || typeof input !== 'object') return result(['Invalid account details'])
  const errors: string[] = []
  if (typeof input.fullName !== 'string' || !input.fullName.trim()) errors.push('Name is required')
  else if (input.fullName.trim().length > 100) errors.push('Name must be 100 characters or fewer')
  if (typeof input.phone !== 'string' || !isValidPhone(input.phone)) errors.push('Enter a valid 10-digit mobile number')
  if (typeof input.password !== 'string' || input.password.length < 8) errors.push('Password must be at least 8 characters')
  else if (input.password.length > 72) errors.push('Password must be 72 characters or fewer')
  return result(errors)
}

export function validateCustomerLogin(input: { phone?: unknown; password?: unknown } | null): ValidationResult {
  if (!input || typeof input !== 'object') return result(['Invalid sign-in details'])
  const errors: string[] = []
  if (typeof input.phone !== 'string' || !isValidPhone(input.phone)) errors.push('Enter a valid 10-digit mobile number')
  if (typeof input.password !== 'string' || !input.password) errors.push('Password is required')
  return result(errors)
}

export function validateCustomerOtpSend(input: { phone?: unknown } | null): ValidationResult {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return result(['Invalid sign-in details'])
  if (typeof input.phone !== 'string' || !isValidPhone(input.phone))
    return result(['Enter a valid 10-digit mobile number'])
  return result([])
}

export function validateCustomerOtpVerify(input: { phone?: unknown; otp?: unknown } | null): ValidationResult {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return result(['Invalid sign-in details'])
  const errors: string[] = []
  if (typeof input.phone !== 'string' || !isValidPhone(input.phone))
    errors.push('Enter a valid 10-digit mobile number')
  if (typeof input.otp !== 'string' || !/^\d{6}$/.test(input.otp))
    errors.push('Enter the 6-digit verification code')
  return result(errors)
}

export function validateProductInput(input: Partial<ProductInput>): ValidationResult {
  const errors: string[] = []
  if (!input.name?.trim()) errors.push('Name is required')
  else if (input.name.trim().length > 100) errors.push('Name must be 100 characters or fewer')
  if (!input.category?.trim()) errors.push('Category is required')
  if (typeof input.price !== 'number' || !Number.isFinite(input.price) || input.price <= 0)
    errors.push('Price must be greater than 0')
  if (!input.unit?.trim()) errors.push('Unit is required')
  if (typeof input.stock !== 'number' || !Number.isInteger(input.stock) || input.stock < 0)
    errors.push('Stock must be a whole number of 0 or more')
  return result(errors)
}

export function validateOrderInput(input: Partial<CreateOrderInput>): ValidationResult {
  if (!input || typeof input !== 'object') return result(['Invalid order details'])
  const errors: string[] = []
  if (typeof input.deliveryAddress !== 'string' || !input.deliveryAddress.trim()) errors.push('Delivery address is required')
  else if (input.deliveryAddress.trim().length > 500) errors.push('Delivery address must be 500 characters or fewer')
  if (!Array.isArray(input.items) || input.items.length === 0) {
    errors.push('Add at least one item to your order')
  } else if (input.items.length > 50 || input.items.some(
    (item) => !item || typeof item !== 'object' || !Number.isInteger(item.productId) || item.productId <= 0 || !Number.isInteger(item.quantity) || item.quantity <= 0,
  )) {
    errors.push('Every item needs a valid product and a quantity of at least 1')
  }
  return result(errors)
}

export function validateOrderStatus(status: unknown): status is OrderStatus {
  return status === 'pending' || status === 'accepted' || status === 'out_for_delivery' || status === 'delivered'
}

export function validateBillInput(input: Partial<CreateBillInput>): ValidationResult {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return result(['Invalid bill details'])
  const errors: string[] = []
  if (!Array.isArray(input.items) || input.items.length === 0) {
    errors.push('Add at least one item to the bill')
  } else if (input.items.length > 50) {
    errors.push('A bill can include at most 50 items')
  } else if (
    input.items.some(
      (item) =>
        !item ||
        typeof item !== 'object' ||
        Array.isArray(item) ||
        !Number.isSafeInteger(item.productId) ||
        item.productId <= 0 ||
        !Number.isSafeInteger(item.quantity) ||
        item.quantity <= 0,
    )
  ) {
    errors.push('Every item needs a valid product and a quantity of at least 1')
  }
  if (!isPercent(input.discountPercent)) errors.push('Discount must be between 0 and 100%')
  if (!isPercent(input.taxPercent)) errors.push('Tax must be between 0 and 100%')
  if (!input.paymentMode || !PAYMENT_MODES.includes(input.paymentMode))
    errors.push('Choose a payment mode')
  if (input.customerPhone && !isValidPhone(input.customerPhone))
    errors.push('Phone must be a 10-digit mobile number')
  if (input.customerName !== undefined && input.customerName !== null && typeof input.customerName !== 'string')
    errors.push('Customer name must be text')
  else if (typeof input.customerName === 'string' && input.customerName.length > 100)
    errors.push('Customer name must be 100 characters or fewer')
  return result(errors)
}