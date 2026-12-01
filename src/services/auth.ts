import type { Customer, CustomerRegistration, User } from '../types'
import { invoke } from './api'

export const auth = {
  login: (username: string, password: string): Promise<User> => invoke('auth:login', { username, password }),
  logout: () => invoke('auth:logout'),
  /** Staff session lives in the main process, so it survives a renderer reload. */
  currentUser: (): Promise<User | null> => invoke('auth:me'),
}

export const customerAuth = {
  register: (input: CustomerRegistration): Promise<Customer> => invoke('customer:register', input),
  login: (phone: string, password: string): Promise<Customer> => invoke('customer:login', { phone, password }),
  requestOtp: (phone: string): Promise<null> => invoke('customer:otp:send', { phone }),
  loginWithOtp: (phone: string, otp: string): Promise<Customer> => invoke('customer:otp:verify', { phone, otp }),
  logout: () => invoke('customer:logout'),
  currentCustomer: (): Promise<Customer | null> => invoke('customer:me'),
}

export const isAdmin = (user: User | null) => user?.role === 'admin'