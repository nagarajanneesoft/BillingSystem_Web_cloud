import { useEffect } from 'react'
import type { Bill } from '../../types'
import { formatCurrency, formatDateTime } from '../../utils/helpers'

interface Props {
  bill: Bill
  onClose: () => void
  onEdit?: () => void
  autoPrint?: boolean
}

/** Thermal-printer style receipt (80mm). Print CSS hides everything else. */
export function Receipt({ bill, onClose, onEdit, autoPrint }: Props) {
  useEffect(() => {
    if (autoPrint) setTimeout(() => window.print(), 300)
  }, [autoPrint])

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="receipt">
          <h3>{import.meta.env.VITE_SHOP_NAME ?? 'Bakery Billing'}</h3>
          {import.meta.env.VITE_SHOP_ADDRESS && <p className="center">{import.meta.env.VITE_SHOP_ADDRESS}</p>}
          <p className="center">
            Bill: <strong>{bill.billNo}</strong>
            <br />
            {formatDateTime(bill.createdAt)}
          </p>
          {bill.customerName && <p>Customer: {bill.customerName} {bill.customerPhone && `(${bill.customerPhone})`}</p>}
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th>Qty</th>
                <th className="num">Amt</th>
              </tr>
            </thead>
            <tbody>
              {bill.items?.map((i) => (
                <tr key={i.productId}>
                  <td>
                    {i.productName}
                    <br />
                    <small>@ {formatCurrency(i.unitPrice)}</small>
                  </td>
                  <td>{i.quantity}</td>
                  <td className="num">{formatCurrency(i.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="totals">
            <dt>Subtotal</dt>
            <dd>{formatCurrency(bill.subtotal)}</dd>
            {bill.discountAmount > 0 && (
              <>
                <dt>Discount ({bill.discountPercent}%)</dt>
                <dd>− {formatCurrency(bill.discountAmount)}</dd>
              </>
            )}
            <dt>GST ({bill.taxPercent}%)</dt>
            <dd>{formatCurrency(bill.taxAmount)}</dd>
            <dt className="grand">Total</dt>
            <dd className="grand">{formatCurrency(bill.total)}</dd>
          </dl>
          <p className="center">
            Paid by {bill.paymentMode.toUpperCase()} · Served by {bill.cashierName}
            <br />
            Thank you! Visit again 🍰
          </p>
        </div>
        <div className="actions no-print">
          {onEdit && (
            <button className="btn ghost" onClick={onEdit}>
              Edit bill
            </button>
          )}
          <button className="btn ghost" onClick={onClose}>
            Close
          </button>
          <button className="btn primary" onClick={() => window.print()}>
            Print
          </button>
        </div>
      </div>
    </div>
  )
}
