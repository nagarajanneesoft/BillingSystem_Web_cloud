import { useCallback, useEffect, useMemo, useState } from "react";
import type { Bill, OrderStatus, StoreOrder } from "../../types";
import { billsDb, ordersDb } from "../../services/database";
import { formatCurrency, formatDateTime, round2 } from "../../utils/helpers";
import { Receipt } from "../billing/Receipt";
import { BillEditor } from "./BillEditor";

const statusLabels: Record<OrderStatus, string> = {
  pending: "Pending",
  accepted: "Accepted",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
};

export function BillHistory({
  includeOnlineOrders = false,
}: {
  includeOnlineOrders?: boolean;
}) {
  const [bills, setBills] = useState<Bill[]>([]);
  const [orders, setOrders] = useState<StoreOrder[]>([]);
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selected, setSelected] = useState<Bill | null>(null);
  const [editing, setEditing] = useState<Bill | null>(null);
  const [error, setError] = useState("");
  const [ordersLoading, setOrdersLoading] = useState(false);

  const load = useCallback(() => {
    setError("");
    billsDb
      .list({ search, from: from || undefined, to: to || undefined })
      .then(setBills)
      .catch((e: Error) => setError(e.message));
  }, [search, from, to]);
  useEffect(load, [load]);

  useEffect(() => {
    if (!includeOnlineOrders) return;
    setOrdersLoading(true);
    ordersDb
      .list()
      .then(setOrders)
      .catch((e: Error) => setError(e.message))
      .finally(() => setOrdersLoading(false));
  }, [includeOnlineOrders]);

  async function open(id: number) {
    try {
      setSelected(await billsDb.get(id));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const total = round2(bills.reduce((s, b) => s + b.total, 0));
  const filteredOrders = useMemo(() => {
    const query = search.trim().toLowerCase();
    return orders.filter((order) => {
      const orderDate = order.createdAt.replace(" ", "T").slice(0, 10);
      const matchesSearch =
        !query ||
        [
          order.orderNo,
          order.customerName,
          order.customerPhone,
          order.deliveryAddress ?? "",
        ].some((value) => value.toLowerCase().includes(query));
      return (
        matchesSearch &&
        (!from || orderDate >= from) &&
        (!to || orderDate <= to)
      );
    });
  }, [orders, search, from, to]);
  const ordersTotal = round2(
    filteredOrders.reduce((sum, order) => sum + order.total, 0),
  );

  return (
    <div className="bill-history">
      <section className="card">
        <div className="row">
          <h2>Counter Bill History</h2>
          <div className="filters">
            <input
              className="search-input"
              placeholder="Bill/order no, customer or phone"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              aria-label="From date"
            />
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              aria-label="To date"
            />
          </div>
        </div>
        {error && <div className="alert">{error}</div>}
        <p className="muted">
          {bills.length} bills · {formatCurrency(total)}
        </p>
        <div className="bill-history-table-wrap">
          <table className="table clickable" aria-label="Counter bill history">
            <thead>
              <tr>
                <th>S.No</th>
                <th>Bill no</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Payment</th>
                <th>Cashier</th>
                <th className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {bills.map((b) => (
                <tr key={b.id} onClick={() => open(b.id)}>
                  <td>{bills.indexOf(b) + 1}</td>
                  <td>{b.billNo}</td>
                  <td>{formatDateTime(b.createdAt)}</td>
                  <td>{b.customerName ?? "—"}</td>
                  <td>{b.paymentMode.toUpperCase()}</td>
                  <td>{b.cashierName}</td>
                  <td className="num">{formatCurrency(b.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {selected && (
          <Receipt
            bill={selected}
            onClose={() => setSelected(null)}
            onEdit={() => {
              setEditing(selected);
              setSelected(null);
            }}
          />
        )}
        {editing && (
          <BillEditor
            bill={editing}
            onClose={() => setEditing(null)}
            onSaved={(updated) => {
              setEditing(null);
              setSelected(updated);
              load();
            }}
          />
        )}
      </section>

      {includeOnlineOrders && (
        <section className="card">
          <div className="row">
            <h2>Online Order History</h2>
            <p className="muted">
              {filteredOrders.length} orders · {formatCurrency(ordersTotal)}
            </p>
          </div>
          {ordersLoading ? (
            <p className="muted">Loading online order history…</p>
          ) : (
            <div className="bill-history-table-wrap">
              <table className="table" aria-label="Online order history">
                <thead>
                  <tr>
                    <th>S.No</th>
                    <th>Order no</th>
                    <th>Date</th>
                    <th>Customer</th>
                    <th>Phone</th>
                    <th>Delivery address</th>
                    <th>Payment</th>
                    <th>Delivery charge</th>
                    <th>Status</th>
                    <th className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOrders.map((order) => (
                    <tr key={order.id}>
                      <td>{filteredOrders.indexOf(order) + 1}</td>
                      <td>{order.orderNo}</td>
                      <td>{formatDateTime(order.createdAt)}</td>
                      <td>{order.customerName}</td>
                      <td>{order.customerPhone}</td>
                      <td>{order.deliveryAddress ?? "—"}</td>
                      <td>
                        {order.paymentMode === "cash"
                          ? order.fulfillmentMode === "delivery"
                            ? "Cash on delivery"
                            : "Cash at pickup"
                          : `${order.paymentMode.toUpperCase()} (legacy order)`}
                      </td>
                      <td>{formatCurrency(order.deliveryCharge)}</td>
                      <td>
                        <span
                          className={`customer-order-badge status-${order.status}`}
                        >
                          {statusLabels[order.status]}
                        </span>
                      </td>
                      <td className="num">{formatCurrency(order.total)}</td>
                    </tr>
                  ))}
                  {!filteredOrders.length && (
                    <tr>
                      <td colSpan={9} className="muted">
                        No online orders found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
