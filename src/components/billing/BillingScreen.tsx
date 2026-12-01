import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Bill, CartItem, PaymentMode, Product } from '../../types'
import { billsDb, productsDb } from '../../services/database'
import { calculateBillTotals, formatCurrency } from '../../utils/helpers'
import { validateBillInput } from '../../utils/validators'
import { ProductSearch } from '../search/ProductSearch'
import { Cart } from './Cart'
import { Receipt } from './Receipt'

const DEFAULT_TAX = Number(import.meta.env.VITE_DEFAULT_TAX_PERCENT ?? 5)

export function BillingScreen() {
  const [products, setProducts] = useState<Product[]>([])
  const [cart, setCart] = useState<CartItem[]>([])
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [discountPercent, setDiscountPercent] = useState(0)
  const [taxPercent, setTaxPercent] = useState(DEFAULT_TAX)
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('cash')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [savedBill, setSavedBill] = useState<Bill | null>(null)
  const [autoPrintSavedBill, setAutoPrintSavedBill] = useState(false)

  const loadProducts = useCallback(() => {
    productsDb.list().then(setProducts).catch((e) => setError(e.message))
  }, [])
  useEffect(loadProducts, [loadProducts])

  const totals = useMemo(() => calculateBillTotals(cart, discountPercent, taxPercent), [cart, discountPercent, taxPercent])

  function addProduct(p: Product) {
    setError('')
    setCart((items) => {
      const existing = items.find((i) => i.productId === p.id)
      if (existing) {
        if (existing.quantity >= p.stock) {
          setError(`Only ${p.stock} ${p.unit} of ${p.name} in stock`)
          return items
        }
        return items.map((i) => (i.productId === p.id ? { ...i, quantity: i.quantity + 1 } : i))
      }
      return [...items, { productId: p.id, name: p.name, unitPrice: p.price, quantity: 1, stock: p.stock }]
    })
  }

  function setQuantity(productId: number, quantity: number) {
    setCart((items) =>
      quantity <= 0
        ? items.filter((i) => i.productId !== productId)
        : items.map((i) => (i.productId === productId ? { ...i, quantity: Math.min(quantity, i.stock) } : i)),
    )
  }

  function reset() {
    setCart([])
    setCustomerName('')
    setCustomerPhone('')
    setDiscountPercent(0)
    setTaxPercent(DEFAULT_TAX)
    setPaymentMode('cash')
    setError('')
  }

  async function save(printAfterSave: boolean) {
    const input = {
      customerName,
      customerPhone,
      items: cart.map((i) => ({ productId: i.productId, quantity: i.quantity })),
      discountPercent,
      taxPercent,
      paymentMode,
    }
    const check = validateBillInput(input)
    if (!check.valid) return setError(check.errors.join('. '))
    setSaving(true)
    try {
      setSavedBill(await billsDb.create(input))
      setAutoPrintSavedBill(printAfterSave)
      reset()
      loadProducts()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="billing">
      <section className="card">
        <h2>Products</h2>
        <ProductSearch products={products} onPick={addProduct} />
      </section>

      <section className="card bill-panel">
        <h2>Current Bill</h2>
        <Cart items={cart} onQuantity={setQuantity} />

        <div className="form-grid">
          <label>
            Customer name
            <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Optional" />
          </label>
          <label>
            Phone
            <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="Optional" />
          </label>
          <label>
            Discount %
            <input type="number" min={0} max={100} value={discountPercent} onChange={(e) => setDiscountPercent(Number(e.target.value))} />
          </label>
          <label>
            Tax (GST) %
            <input type="number" min={0} max={100} value={taxPercent} onChange={(e) => setTaxPercent(Number(e.target.value))} />
          </label>
        </div>

        <div className="payment-modes">
          {(['cash', 'card', 'upi'] as PaymentMode[]).map((m) => (
            <button key={m} className={`chip ${paymentMode === m ? 'active' : ''}`} onClick={() => setPaymentMode(m)}>
              {m.toUpperCase()}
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
          <button className="btn ghost" onClick={reset} disabled={saving || cart.length === 0}>
            Clear
          </button>
          <button className="btn ghost" onClick={() => save(false)} disabled={saving || cart.length === 0}>
            Save
          </button>
          <button className="btn primary" onClick={() => save(true)} disabled={saving || cart.length === 0} title="Save bill and print">
            {saving ? 'Saving…' : 'Print'}
          </button>
        </div>
      </section>

      {savedBill && (
        <Receipt
          bill={savedBill}
          onClose={() => {
            setSavedBill(null)
            setAutoPrintSavedBill(false)
          }}
          autoPrint={autoPrintSavedBill}
        />
      )}
    </div>
  )
}
