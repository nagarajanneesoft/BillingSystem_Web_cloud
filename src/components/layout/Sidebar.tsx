import type { User } from '../../types'
import { isAdmin } from '../../services/auth'

export type Page = 'dashboard' | 'billing' | 'products' | 'bills' | 'orders'

const NAV: { page: Page; label: string; icon: string; adminOnly?: boolean }[] = [
  { page: 'billing', label: 'New Bill', icon: '🧾' },
  { page: 'dashboard', label: 'Dashboard', icon: '📊' },
  { page: 'bills', label: 'Bill History', icon: '📚' },
  { page: 'products', label: 'Products', icon: '🥐', adminOnly: true },
  { page: 'orders', label: 'Online Orders', icon: '🛍️', adminOnly: true },
]

interface Props {
  page: Page
  user: User
  onNavigate: (page: Page) => void
  onLogout: () => void
}

export function Sidebar({ page, user, onNavigate, onLogout }: Props) {
  return (
    <aside className="sidebar">
      <div className="brand">🍞 {import.meta.env.VITE_SHOP_NAME ?? 'Bakery Billing'}</div>
      <nav>
        {NAV.filter((n) => !n.adminOnly || isAdmin(user)).map((n) => (
          <button
            key={n.page}
            className={`nav-item ${page === n.page ? 'active' : ''}`}
            onClick={() => onNavigate(n.page)}
          >
            <span aria-hidden>{n.icon}</span> {n.label}
          </button>
        ))}
      </nav>
      <div className="sidebar-footer">
        <div className="who">
          {user.fullName}
          <small>{user.role}</small>
        </div>
        <button className="btn ghost" onClick={onLogout}>
          Sign out
        </button>
      </div>
    </aside>
  )
}
