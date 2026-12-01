export type Role = 'admin' | 'cashier'
export type PaymentMode = 'cash' | 'card' | 'upi'
export type OrderPaymentMode = 'cash' | 'upi'
export type FulfillmentMode = 'pickup' | 'delivery'
export type OrderStatus = 'pending' | 'accepted' | 'out_for_delivery' | 'delivered'
export const ORDER_STATUSES: OrderStatus[] = ['pending', 'accepted', 'out_for_delivery', 'delivered']

export interface User {
  id: number
  username: string
  fullName: string
  role: Role
}

export interface Customer {
  id: number
  fullName: string
  phone: string
}

export interface CustomerRegistration {
  fullName: string
  phone: string
  password: string
}

export interface Product {
  id: number
  name: string
  category: string
  price: number
  unit: string
  stock: number
  isActive: boolean
}

export type ProductInput = Omit<Product, 'id' | 'isActive'>

export interface CartItem {
  productId: number
  name: string
  unitPrice: number
  quantity: number
  stock: number
}

export interface BillTotals {
  subtotal: number
  discountAmount: number
  taxAmount: number
  total: number
}

export interface CreateBillInput {
  customerName?: string
  customerPhone?: string
  items: { productId: number; quantity: number }[]
  discountPercent: number
  taxPercent: number
  paymentMode: PaymentMode
}

export interface BillItem {
  productId: number
  productName: string
  unitPrice: number
  quantity: number
  lineTotal: number
}

export interface Bill extends BillTotals {
  id: number
  billNo: string
  customerName: string | null
  customerPhone: string | null
  discountPercent: number
  taxPercent: number
  paymentMode: PaymentMode
  cashierName: string
  createdAt: string
  items?: BillItem[]
}

export interface CreateOrderInput {
  deliveryAddress: string
  items: { productId: number; quantity: number }[]
}

export interface OrderItem {
  productId: number
  productName: string
  unitPrice: number
  quantity: number
  lineTotal: number
}

export interface StoreOrder {
  id: number
  orderNo: string
  customerName: string
  customerPhone: string
  fulfillmentMode: FulfillmentMode
  deliveryAddress: string | null
  paymentMode: OrderPaymentMode
  subtotal: number
  deliveryCharge: number
  total: number
  status: OrderStatus
  createdAt: string
  items: OrderItem[]
}

export interface BillFilter {
  search?: string
  from?: string
  to?: string
  limit?: number
}

export interface DashboardStats {
  todaySales: number
  todayBills: number
  monthSales: number
  topProducts: { name: string; quantity: number; revenue: number }[]
  lowStock: Pick<Product, 'id' | 'name' | 'stock' | 'unit'>[]
  recentBills: Bill[]
}

/** Request/response shape of every IPC channel between renderer and main. */
export interface IpcContract {
  'auth:login': { req: { username: string; password: string }; res: User }
  'auth:logout': { req: void; res: null }
  'auth:me': { req: void; res: User | null }
  'customer:register': { req: CustomerRegistration; res: Customer }
  'customer:login': { req: { phone: string; password: string }; res: Customer }
  'customer:otp:send': { req: { phone: string }; res: null }
  'customer:otp:verify': { req: { phone: string; otp: string }; res: Customer }
  'customer:me': { req: void; res: Customer | null }
  'customer:logout': { req: void; res: null }
  'products:list': { req: { search?: string; includeInactive?: boolean }; res: Product[] }
  'products:create': { req: ProductInput; res: Product }
  'products:update': { req: { id: number; data: ProductInput }; res: Product }
  'products:delete': { req: { id: number }; res: null }
  'storefront:products': { req: void; res: Product[] }
  'orders:create': { req: CreateOrderInput; res: StoreOrder }
  'orders:list': { req: void; res: StoreOrder[] }
  'orders:mine': { req: void; res: StoreOrder[] }
  'orders:update-status': { req: { id: number; status: OrderStatus }; res: StoreOrder }
  'bills:create': { req: CreateBillInput; res: Bill }
  'bills:update': { req: { id: number; input: CreateBillInput }; res: Bill }
  'bills:list': { req: BillFilter; res: Bill[] }
  'bills:get': { req: { id: number }; res: Bill }
  'dashboard:stats': { req: void; res: DashboardStats }
}

export type Channel = keyof IpcContract
export type IpcRequest<C extends Channel> = IpcContract[C]['req']
export type IpcResponse<C extends Channel> = IpcContract[C]['res']
export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: string }

export const CHANNELS = [
  'auth:login',
  'auth:logout',
  'auth:me',
  'customer:register',
  'customer:login',
  'customer:otp:send',
  'customer:otp:verify',
  'customer:me',
  'customer:logout',
  'products:list',
  'products:create',
  'products:update',
  'products:delete',
  'storefront:products',
  'orders:create',
  'orders:list',
  'orders:mine',
  'orders:update-status',
  'bills:create',
  'bills:update',
  'bills:list',
  'bills:get',
  'dashboard:stats',
] as const satisfies readonly Channel[]

export interface BakeryApi {
  invoke<C extends Channel>(channel: C, payload?: IpcRequest<C>): Promise<IpcResult<IpcResponse<C>>>
}

declare global {
  interface Window {
    api: BakeryApi
  }
}
