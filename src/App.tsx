import { useEffect, useState } from 'react'
import type { User } from './types'
import { auth, isAdmin } from './services/auth'
import { LoginForm } from './components/auth/LoginForm'
import { Sidebar, type Page } from './components/layout/Sidebar'
import { Dashboard } from './components/dashboard/Dashboard'
import { BillingScreen } from './components/billing/BillingScreen'
import { ProductsPage } from './components/products/ProductsPage'
import { BillHistory } from './components/bills/BillHistory'
import { Storefront } from './components/storefront/Storefront'
import { OrdersPage } from './components/orders/OrdersPage'

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [checking, setChecking] = useState(true)
  const [page, setPage] = useState<Page>('billing')
  const [staffLogin, setStaffLogin] = useState(false)

  useEffect(() => {
    auth
      .currentUser()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setChecking(false))
  }, [])

  if (checking) return <div className="splash">Loading…</div>
  if (!user) return staffLogin ? <LoginForm onLogin={setUser} onBack={() => setStaffLogin(false)} /> : <Storefront onStaffLogin={() => setStaffLogin(true)} />

  const logout = async () => {
    await auth.logout()
    setUser(null)
    setPage('billing')
    setStaffLogin(false)
  }

  return (
    <div className="shell">
      <Sidebar page={page} onNavigate={setPage} user={user} onLogout={logout} />
      <main className="content">
        {page === 'dashboard' && <Dashboard />}
        {page === 'billing' && <BillingScreen />}
        {page === 'products' && isAdmin(user) && <ProductsPage />}
        {page === 'bills' && <BillHistory includeOnlineOrders={isAdmin(user)} />}
        {page === 'orders' && isAdmin(user) && <OrdersPage />}
      </main>
    </div>
  )
}
