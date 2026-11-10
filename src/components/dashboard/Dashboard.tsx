import { useEffect, useState } from 'react'
import type { DashboardStats } from '../../types'
import { dashboardDb } from '../../services/database'
import { formatCurrency, formatDateTime } from '../../utils/helpers'

export function Dashboard() {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    dashboardDb.stats().then(setStats).catch((e) => setError(e.message))
  }, [])

  if (error) return <div className="alert">{error}</div>
  if (!stats) return <p className="muted">Loading…</p>

  const maxQty = Math.max(1, ...stats.topProducts.map((t) => t.quantity))

  return (
    <div className="dashboard">
      <div className="stat-row">
        <div className="card stat">
          <span className="muted">Today's sales</span>
          <strong>{formatCurrency(stats.todaySales)}</strong>
        </div>
        <div className="card stat">
          <span className="muted">Bills today</span>
          <strong>{stats.todayBills}</strong>
        </div>
        <div className="card stat">
          <span className="muted">This month</span>
          <strong>{formatCurrency(stats.monthSales)}</strong>
        </div>
      </div>

      <div className="two-col">
        <section className="card">
          <h2>Top sellers (last 7 days)</h2>
          {stats.topProducts.length === 0 && <p className="muted">No sales yet.</p>}
          {stats.topProducts.map((t) => (
            <div key={t.name} className="bar-row">
              <span>{t.name}</span>
              <div className="bar">
                <div style={{ width: `${(t.quantity / maxQty) * 100}%` }} />
              </div>
              <span className="num">{t.quantity} · {formatCurrency(t.revenue)}</span>
            </div>
          ))}
        </section>

        <section className="card">
          <h2>Low stock</h2>
          {stats.lowStock.length === 0 && <p className="muted">All products are well stocked.</p>}
          <ul className="plain">
            {stats.lowStock.map((p) => (
              <li key={p.id}>
                {p.name} <span className="warn">{p.stock} {p.unit}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="card">
        <h2>Recent bills</h2>
        <table className="table">
          <tbody>
            {stats.recentBills.map((b) => (
              <tr key={b.id}>
                <td>{b.billNo}</td>
                <td>{formatDateTime(b.createdAt)}</td>
                <td>{b.customerName ?? '—'}</td>
                <td className="num">{formatCurrency(b.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
