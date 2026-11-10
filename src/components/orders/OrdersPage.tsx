import { useCallback, useEffect, useState } from 'react'
import { ORDER_STATUSES, type DashboardStats, type OrderStatus, type StoreOrder } from '../../types'
import { dashboardDb, ordersDb } from '../../services/database'
import { formatCurrency, formatDateTime } from '../../utils/helpers'
import { validateOrderStatus } from '../../utils/validators'

const statusLabels: Record<OrderStatus, string> = {
  pending: 'Pending',
  accepted: 'Accepted',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
}

export function OrdersPage() {
  const [orders, setOrders] = useState<StoreOrder[]>([])
  const [salesStats, setSalesStats] = useState<DashboardStats | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [updating, setUpdating] = useState<number | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    setError('')
    ordersDb.list()
      .then(setOrders)
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false))
    dashboardDb.stats()
      .then(setSalesStats)
      .catch((err: Error) => setError(err.message))
  }, [])

  useEffect(load, [load])

  async function changeStatus(orderId: number, status: string) {
    if (!validateOrderStatus(status)) return setError('Choose a valid order status')
    setUpdating(orderId)
    setError('')
    try {
      const updated = await ordersDb.updateStatus(orderId, status)
      setOrders((current) => current.map((order) => order.id === updated.id ? updated : order))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setUpdating(null)
    }
  }

  const pendingCount = orders.filter((order) => order.status === 'pending').length
  const today = new Date().toDateString()
  const todayCount = orders.filter((order) => new Date(order.createdAt.replace(' ', 'T')).toDateString() === today).length

  return (
    <section className="orders-page">
      <div className="orders-heading">
        <div><span className="store-eyebrow">CUSTOMER ORDERS</span><h1>Online orders</h1><p className="muted">Accept new orders and manually update delivery progress.</p></div>
        <button className="btn ghost" onClick={load} disabled={loading}>↻ Refresh</button>
      </div>
      <div className="stat-row">
        <div className="card stat">
          <span className="muted">Today's sales</span>
          <strong>{salesStats ? formatCurrency(salesStats.todaySales) : '\u2014'}</strong>
        </div>
        <div className="card stat">
          <span className="muted">Bills today</span>
          <strong>{salesStats?.todayBills ?? '\u2014'}</strong>
        </div>
        <div className="card stat">
          <span className="muted">This month</span>
          <strong>{salesStats ? formatCurrency(salesStats.monthSales) : '\u2014'}</strong>
        </div>
      </div>
      <div className="order-stats">
        <div className="card"><span>Awaiting acceptance</span><strong>{pendingCount}</strong></div>
        <div className="card"><span>Received today</span><strong>{todayCount}</strong></div>
        <div className="card"><span>All orders</span><strong>{orders.length}</strong></div>
      </div>
      {error && <div className="alert">{error}</div>}
      {loading ? <div className="card order-empty">Loading orders…</div> : orders.length === 0 ? (
        <div className="card order-empty"><span className="order-empty-icon">🧁</span><h2>No orders yet</h2><p className="muted">New customer delivery orders will appear here.</p></div>
      ) : (
        <div className="order-list">
          {orders.map((order) => (
            <article className="card order-card" key={order.id}>
              <div className="order-card-top"><div><span className="order-number">{order.orderNo}</span><span className="order-date">{formatDateTime(order.createdAt)}</span></div>
                <label className="admin-status-control">Order status
                  <select aria-label={`Order status ${order.orderNo}`} className={`order-status-select status-${order.status}`} value={order.status} disabled={updating === order.id} onChange={(event) => void changeStatus(order.id, event.target.value)}>
                    {ORDER_STATUSES.map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}
                  </select>
                </label>
              </div>
              <div className="order-card-body">
                <div className="order-customer"><strong>{order.customerName}</strong><a href={`tel:${order.customerPhone}`}>{order.customerPhone}</a><span>{order.fulfillmentMode === 'delivery' ? 'Delivery' : 'Pickup'} · {order.paymentMode === 'cash' ? order.fulfillmentMode === 'delivery' ? 'Cash on delivery' : 'Cash at pickup' : `${order.paymentMode.toUpperCase()} (legacy order)`}</span>{order.deliveryAddress && <span className="order-address">{order.deliveryAddress}</span>}</div>
                <ul className="order-items">{order.items.map((item) => <li key={`${order.id}-${item.productId}`}><span>{item.quantity} × {item.productName}</span><strong>{formatCurrency(item.lineTotal)}</strong></li>)}{order.deliveryCharge > 0 && <li><span>Delivery charge</span><strong>{formatCurrency(order.deliveryCharge)}</strong></li>}</ul>
              </div>
              <div className="order-total"><span>Total</span><strong>{formatCurrency(order.total)}</strong></div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
