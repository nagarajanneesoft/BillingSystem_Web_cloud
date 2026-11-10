import type { CartItem } from '../../types'
import { formatCurrency, round2 } from '../../utils/helpers'

interface Props {
  items: CartItem[]
  onQuantity: (productId: number, quantity: number) => void
}

export function Cart({ items, onQuantity }: Props) {
  if (items.length === 0) return <p className="muted empty-cart">Pick products on the left to start a bill.</p>

  return (
    <table className="table cart">
      <thead>
        <tr>
          <th>Item</th>
          <th>Price</th>
          <th>Qty</th>
          <th className="num">Amount</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {items.map((i) => (
          <tr key={i.productId}>
            <td>{i.name}</td>
            <td>{formatCurrency(i.unitPrice)}</td>
            <td>
              <div className="qty">
                <button onClick={() => onQuantity(i.productId, i.quantity - 1)} aria-label="Decrease">−</button>
                <input
                  type="number"
                  min={1}
                  max={i.stock}
                  value={i.quantity}
                  onChange={(e) => onQuantity(i.productId, Math.floor(Number(e.target.value)))}
                />
                <button onClick={() => onQuantity(i.productId, i.quantity + 1)} disabled={i.quantity >= i.stock} aria-label="Increase">
                  +
                </button>
              </div>
            </td>
            <td className="num">{formatCurrency(round2(i.unitPrice * i.quantity))}</td>
            <td>
              <button className="link danger" onClick={() => onQuantity(i.productId, 0)}>
                Remove
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
