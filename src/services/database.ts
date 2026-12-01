import type { BillFilter, CreateBillInput, CreateOrderInput, OrderStatus, ProductInput } from '../types'
import { invoke } from './api'

// Renderer-side data access. All SQL runs in the main process (electron/repositories).

export const productsDb = {
  list: (search?: string, includeInactive = false) => invoke('products:list', { search, includeInactive }),
  create: (data: ProductInput) => invoke('products:create', data),
  update: (id: number, data: ProductInput) => invoke('products:update', { id, data }),
  remove: (id: number) => invoke('products:delete', { id }),
}

export const storefrontDb = {
  products: () => invoke('storefront:products'),
  createOrder: (input: CreateOrderInput) => invoke('orders:create', input),
}

export const ordersDb = {
  list: () => invoke('orders:list'),
  mine: () => invoke('orders:mine'),
  updateStatus: (id: number, status: OrderStatus) => invoke('orders:update-status', { id, status }),
}

export const billsDb = {
  create: (input: CreateBillInput) => invoke('bills:create', input),
  update: (id: number, input: CreateBillInput) => invoke('bills:update', { id, input }),
  list: (filter: BillFilter = {}) => invoke('bills:list', filter),
  get: (id: number) => invoke('bills:get', { id }),
}

export const dashboardDb = {
  stats: () => invoke('dashboard:stats'),
}
