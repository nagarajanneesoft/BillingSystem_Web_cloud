import { useEffect, useMemo, useState } from 'react'
import type { Bill, CartItem, CreateBillInput, PaymentMode, Product } from '../../types'
import { billsDb, productsDb } from '../../services/database'
import { calculateBillTotals, formatCurrency } from '../../utils/helpers'
import { validateBillInput } from '../../utils/validators'
import { Cart } from '../billing/Cart'
import { ProductSearch } from '../search/ProductSearch'

interface Props {
  bill: Bill
  onClose: () => void
  onSaved: (bill: Bill) => void
}

export function BillEditor({ bill, onClose, onSaved }: Props) {
  const [products, setProducts] = useState<Product[]>([])
  const [items, setItems] = useState<CartItem[]>(() =>
    (bill.items ?? []).map((item) => ({
      productId: item.productId,
      name: item.productName,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      stock: item.quantity,
    })),
  )
  const [customerName, setCustomerName] = useState(bill.customerName ?? '')
  const [customerPhone, setCustomerPhone] = useState(bill.customerPhone ?? '')
  const [discountPercent, setDiscountPercent] = useState(bill.discountPercent)
  const [taxPercent, setTaxPercent] = useState(bill.taxPercent)
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(bill.paymentMode)
  const [error, setError] = useState('')
  const [loadingProducts, setLoadingProducts] = useState(true)
  const [saving, setSaving] = useState(false)

  const originalQuantities = useMemo(() => {
    const quantities = new Map<number, number>()
    for (const item of bill.items ?? []) {
      quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity)
    }
    return quantities
  }, [bill.items])

  useEffect(() => {
    let cancelled = false
    productsDb
      .list(undefined, true)
      .then((loaded) => {
        if (cancelled) return
        setProducts(loaded)
        setItems((current) =>
          current.map((item) => {
            const product = loaded.find((candidate) => candidate.id === item.productId)
            const originalQuantity = originalQuantities.get(item.productId) ?? 0
            return {
              ...item,
              stock: product?.isActive ? product.stock + originalQuantity : originalQuantity,
            }
          }),
        )
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message)
      })
      .finally(() => {
        if (!cancelled) setLoadingProducts(false)
      })
    return () => {
      cancelled = true
    }
  }, [bill.id, originalQuantities])

  const searchableProducts = useMemo(
    () =>
      products
        .filter((product) => product.isActive)
        .map((product) => {
          const originalItem = bill.items?.find((item) => item.productId === product.id)
          return {
            ...product,
            name: originalItem?.productName ?? product.name,
            price: originalItem?.unitPrice ?? product.price,
            stock: product.stock + (originalQuantities.get(product.id) ?? 0),
          }
        }),
    [bill.items, products, originalQuantities],
  )
  const totals = useMemo(
    () => calculateBillTotals(items, discountPercent, taxPercent),
    [items, discountPercent, taxPercent],
  )

  function addProduct(product: Product) {
    if (saving) return
    setError('')
    setItems((current) => {
      const existing = current.find((item) => item.productId === product.id)
      if (existing) {
        if (existing.quantity >= existing.stock) {
          setError(`Only ${existing.stock} ${product.unit} of ${product.name} available for this bill`)
          return current
        }
        return current.map((item) =>
          item.productId === product.id ? { ...item, quantity: item.quantity + 1 } : item,
        )
      }
      if (product.stock < 1) {
        setError(`${product.name} is out of stock`)
        return current
      }
      return [
        ...current,
        {
          productId: product.id,
          name: product.name,
          unitPrice: product.price,
          quantity: 1,
          stock: product.stock,
        },
      ]
    })
  }

  function setQuantity(productId: number, quantity: number) {
    if (saving || !Number.isFinite(quantity)) return
    setItems((current) =>
      quantity <= 0
        ? current.filter((item) => item.productId !== productId)
        : current.map((item) =>
            item.productId === productId
              ? { ...item, quantity: Math.min(quantity, item.stock) }
              : item,
          ),
    )
  }

  async function save() {
    const input: CreateBillInput = {
      customerName,
      customerPhone,
      items: items.map((item) => ({ productId: item.productId, quantity: item.quantity })),
      discountPercent,
      taxPercent,
      paymentMode,
    }
    const check = validateBillInput(input)
    if (!check.valid) {
      setError(check.errors.join('. '))
      return
    }
    setSaving(true)
    setError('')
    try {
      onSaved(await billsDb.update(bill.id, input))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={saving ? undefined : onClose}>
      <div className="modal bill-editor-modal" onClick={(event) => event.stopPropagation()}>
        <div className="row">
          <h2>Edit bill {bill.billNo}</h2>
          <button className="btn ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
        </div>
        <h3>Products</h3>
        {loadingProducts ? (
          <p className="muted">Loading products…</p>
        ) : (
          <ProductSearch products={searchableProducts} onPick={addProduct} />
        )}
        <h3>Bill items</h3>
        <Cart items={items} onQuantity={setQuantity} />
        <div className="form-grid">
          <label>
            Customer name
            <input value={customerName} onChange={(event) => setCustomerName(event.target.value)} placeholder="Optional" disabled={saving} />
          </label>
          <label>
            Phone
            <input value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} placeholder="Optional" disabled={saving} />
          </label>
          <label>
            Discount %
            <input type="number" min={0} max={100} value={discountPercent} onChange={(event) => setDiscountPercent(Number(event.target.value))} disabled={saving} />
          </label>
          <label>
            Tax (GST) %
            <input type="number" min={0} max={100} value={taxPercent} onChange={(event) => setTaxPercent(Number(event.target.value))} disabled={saving} />
          </label>
        </div>
        <div className="payment-modes">
          {(['cash', 'card', 'upi'] as PaymentMode[]).map((mode) => (
            <button
              key={mode}
              className={`chip ${paymentMode === mode ? 'active' : ''}`}
              onClick={() => setPaymentMode(mode)}
              disabled={saving}
            >
              {mode.toUpperCase()}
            </button>
          ))}
        </div>
        <dl className="totals">
          <dt>Subtotal</dt>
          <dd>{formatCurrency(totals.subtotal)}</dd>
          <dt>Discount</dt>
          <dd>− {formatCurrency(totals.discountAmount)}</dd>
          <dt>Tax</dt>
          <dd>{formatCurrency(totals.taxAmount)}</dd>
          <dt className="grand">Total</dt>
          <dd className="grand">{formatCurrency(totals.total)}</dd>
        </dl>
        {error && <div className="alert">{error}</div>}
        <div className="actions">
          <button className="btn ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button className="btn primary" onClick={save} disabled={saving || loadingProducts || items.length === 0}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </div>
    </div>
  )
}