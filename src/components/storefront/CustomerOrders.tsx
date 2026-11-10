import { useCallback, useEffect, useState } from 'react'
import { ORDER_STATUSES, type StoreOrder } from '../../types'
import { ordersDb } from '../../services/database'
import { formatCurrency, formatDateTime } from '../../utils/helpers'

const statusLabels: Record<string, string> = {
  pending: 'Pending',
  accepted: 'Accepted',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
}

export function CustomerOrders({ orderPlaced, onBack }: { orderPlaced: string; onBack: () => void }) {
  const [orders, setOrders] = useState<StoreOrder[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(() => {
    setLoading(true)
    setError('')
    ordersDb.mine()
      .then(setOrders)
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  useEffect(load, [load])

  return (
    <section className="customer-orders-page">
      <div className="customer-orders-heading">
        <div><span className="store-eyebrow">YOUR ACCOUNT</span><h2>My orders</h2><p>Track each bakery delivery from acceptance to your door.</p></div>
        <div className="customer-orders-actions"><button className="btn ghost" onClick={load} disabled={loading}>↻ Refresh</button><button className="store-primary-link" onClick={onBack}>Back to menu</button></div>
      </div>
      {orderPlaced && <div className="store-success"><span>✓</span><div><strong>Order placed successfully</strong><p>Your order <b>{orderPlaced}</b> is now being reviewed by the bakery.</p></div></div>}
      {error && <div className="alert">{error}</div>}
      {loading ? <div className="store-empty">Loading your orders…</div> : orders.length === 0 ? (
        <div className="store-empty customer-orders-empty"><span>🛍️</span><strong>No orders yet</strong><p>Your delivery orders will show up here.</p><button className="store-primary-link" onClick={onBack}>Explore the menu</button></div>
      ) : <div className="customer-order-list">
        {orders.map((order) => {
          const statusIndex = ORDER_STATUSES.indexOf(order.status)
          return <article className="customer-order-card" key={order.id}>
            <div className="customer-order-top"><div><strong>{order.orderNo}</strong><span>{formatDateTime(order.createdAt)}</span></div><span className={`customer-order-badge status-${order.status}`}>{statusLabels[order.status] ?? order.status}</span></div>
            <div className="order-progress" aria-label={`Order status: ${statusLabels[order.status]}`}>
              {ORDER_STATUSES.map((status, index) => <div className={`order-progress-step ${index <= statusIndex ? 'complete' : ''} ${index === statusIndex ? 'current' : ''}`} key={status}><span />{statusLabels[status]}</div>)}
            </div>
            <div className="customer-order-content">
              <div><span className="store-field-label">DELIVERY ADDRESS</span><p>{order.deliveryAddress || 'Address unavailable'}</p><small>Cash on delivery</small></div>
              <ul className="order-items">{order.items.map((item) => <li key={`${order.id}-${item.productId}`}><span>{item.quantity} × {item.productName}</span><strong>{formatCurrency(item.lineTotal)}</strong></li>)}{order.deliveryCharge > 0 && <li><span>Delivery charge</span><strong>{formatCurrency(order.deliveryCharge)}</strong></li>}</ul>
            </div>
            <div className="order-total"><span>Order total</span><strong>{formatCurrency(order.total)}</strong></div>
          </article>
        })}
      </div>}
    </section>
  )
}
