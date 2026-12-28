import { useState } from 'react'
import { Link } from 'react-router-dom'
import { updateOrder } from '@/features/orders/orders.api'
import {
  GROUP_LABEL,
  groupOf,
  MACHINE_GROUPS,
  PRINT_SIZES,
  SIZE_LABEL,
} from './capacity'
import type { QueueOrder } from './capacity.api'
import './capacity.css'

// Orders that count as "Mediano" because nobody said how big they are: one
// tap each.
export default function UnsizedOrders({
  orders,
  onChanged,
}: {
  orders: readonly QueueOrder[]
  onChanged: () => void
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const list = orders.filter(
    (o) => !o.print_size && o.print_hours == null && !o.waiting_reason?.trim(),
  )
  if (list.length === 0) return null

  async function save(id: string, fields: Parameters<typeof updateOrder>[1]) {
    setBusy(id)
    setError(null)
    try {
      await updateOrder(id, fields)
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <details className="cap-unsized">
      <summary>
        <strong>
          {list.length === 1
            ? '1 pedido sin tamaño'
            : `${list.length} pedidos sin tamaño`}
        </strong>{' '}
        <span className="muted">
          Cuentan como Mediano hasta que los clasifiques.
        </span>
      </summary>
      {error && (
        <p className="banner banner--error" role="alert">
          {error}
        </p>
      )}
      <ul>
        {list.map((o) => (
          <li key={o.id}>
            <Link to={`/admin/orders/${o.id}`}>
              <strong>{o.title ?? 'Pedido'}</strong>
              <span className="muted"> · {o.customer}</span>
            </Link>
            <span
              className="chips"
              role="group"
              aria-label={`Máquina de ${o.title ?? o.customer}`}
            >
              {MACHINE_GROUPS.map((g) => (
                <button
                  key={g}
                  type="button"
                  className="chip"
                  aria-pressed={groupOf(o.machine_group) === g}
                  disabled={busy === o.id}
                  onClick={() => void save(o.id, { machine_group: g })}
                >
                  {GROUP_LABEL[g]}
                </button>
              ))}
            </span>
            <span
              className="chips"
              role="group"
              aria-label={`Tamaño de ${o.title ?? o.customer}`}
            >
              {PRINT_SIZES.map((size) => (
                <button
                  key={size}
                  type="button"
                  className="chip"
                  disabled={busy === o.id}
                  onClick={() => void save(o.id, { print_size: size })}
                >
                  {SIZE_LABEL[size]}
                </button>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </details>
  )
}
