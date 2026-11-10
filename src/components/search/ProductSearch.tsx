import { useMemo, useState } from 'react'
import type { Product } from '../../types'
import { formatCurrency } from '../../utils/helpers'

interface Props {
  products: Product[]
  onPick: (product: Product) => void
}

/** Search box + category filter + tappable product tiles. Enter adds the first match. */
export function ProductSearch({ products, onPick }: Props) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All')

  const categories = useMemo(() => ['All', ...new Set(products.map((p) => p.category))], [products])

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    return products.filter(
      (p) =>
        (category === 'All' || p.category === category) &&
        (!q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)),
    )
  }, [products, query, category])

  return (
    <div className="product-search">
      <input
        className="search-input"
        placeholder="Search products…  (Enter adds the first match)"
        value={query}
        autoFocus
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && matches[0] && matches[0].stock > 0) {
            onPick(matches[0])
            setQuery('')
          }
        }}
      />
      <div className="chips">
        {categories.map((c) => (
          <button key={c} className={`chip ${c === category ? 'active' : ''}`} onClick={() => setCategory(c)}>
            {c}
          </button>
        ))}
      </div>
      <div className="tiles">
        {matches.map((p) => (
          <button key={p.id} className="tile" disabled={p.stock <= 0} onClick={() => onPick(p)}>
            <strong>{p.name}</strong>
            <span>{formatCurrency(p.price)} / {p.unit}</span>
            <small className={p.stock <= 10 ? 'warn' : 'muted'}>
              {p.stock > 0 ? `${p.stock} in stock` : 'Out of stock'}
            </small>
          </button>
        ))}
        {matches.length === 0 && <p className="muted">No products match “{query}”.</p>}
      </div>
    </div>
  )
}
