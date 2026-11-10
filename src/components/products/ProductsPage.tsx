import { useCallback, useEffect, useState, type FormEvent } from 'react'
import type { Product, ProductInput } from '../../types'
import { productsDb } from '../../services/database'
import { formatCurrency } from '../../utils/helpers'
import { validateProductInput } from '../../utils/validators'

const EMPTY: ProductInput = { name: '', category: '', price: 0, unit: 'pcs', stock: 0 }

export function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([])
  const [search, setSearch] = useState('')
  const [form, setForm] = useState<ProductInput>(EMPTY)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    productsDb.list(search, true).then(setProducts).catch((e) => setError(e.message))
  }, [search])
  useEffect(load, [load])

  const set = <K extends keyof ProductInput>(key: K, value: ProductInput[K]) => setForm((f) => ({ ...f, [key]: value }))

  function edit(p: Product) {
    setEditingId(p.id)
    setForm({ name: p.name, category: p.category, price: p.price, unit: p.unit, stock: p.stock })
    setError('')
  }

  function cancel() {
    setEditingId(null)
    setForm(EMPTY)
    setError('')
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const check = validateProductInput(form)
    if (!check.valid) return setError(check.errors.join('. '))
    try {
      if (editingId) await productsDb.update(editingId, form)
      else await productsDb.create(form)
      cancel()
      load()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function deactivate(p: Product) {
    if (!confirm(`Hide "${p.name}" from billing? Past bills are kept.`)) return
    try {
      await productsDb.remove(p.id)
      load()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <div className="two-col">
      <section className="card">
        <div className="row">
          <h2>Products</h2>
          <input className="search-input" placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Category</th>
              <th className="num">Price</th>
              <th className="num">Stock</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id} className={p.isActive ? '' : 'inactive'}>
                <td>{p.name}{!p.isActive && ' (hidden)'}</td>
                <td>{p.category}</td>
                <td className="num">{formatCurrency(p.price)} / {p.unit}</td>
                <td className={`num ${p.stock <= 10 ? 'warn' : ''}`}>{p.stock}</td>
                <td className="row-actions">
                  <button className="link" onClick={() => edit(p)}>Edit</button>
                  {p.isActive && <button className="link danger" onClick={() => deactivate(p)}>Hide</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <form className="card" onSubmit={submit}>
        <h2>{editingId ? 'Edit product' : 'Add product'}</h2>
        <label>
          Name
          <input value={form.name} onChange={(e) => set('name', e.target.value)} />
        </label>
        <label>
          Category
          <input value={form.category} onChange={(e) => set('category', e.target.value)} placeholder="Bread, Cakes, Pastry…" />
        </label>
        <div className="form-grid">
          <label>
            Price (₹)
            <input type="number" step="0.01" min={0} value={form.price} onChange={(e) => set('price', Number(e.target.value))} />
          </label>
          <label>
            Unit
            <input value={form.unit} onChange={(e) => set('unit', e.target.value)} placeholder="pcs, kg, loaf" />
          </label>
          <label>
            Stock
            <input type="number" min={0} step={1} value={form.stock} onChange={(e) => set('stock', Number(e.target.value))} />
          </label>
        </div>
        {error && <div className="alert">{error}</div>}
        <div className="actions">
          {editingId && <button type="button" className="btn ghost" onClick={cancel}>Cancel</button>}
          <button className="btn primary">{editingId ? 'Save changes' : 'Add product'}</button>
        </div>
      </form>
    </div>
  )
}
