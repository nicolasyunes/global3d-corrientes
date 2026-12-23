import { useState, type FormEvent } from 'react'
import { hoursField } from '@/features/capacity/plates'
import { parseHours } from '@/features/capacity/capacity'
import type { StartJob } from './machines.api'
import type { StockProduct } from './recommend'

// Anything that is not in an order: stock for the shop, a test, a spare part.
export default function ManualJob({
  printerId,
  products,
  busy,
  onStart,
  onCancel,
}: {
  printerId: string
  products: readonly StockProduct[]
  busy: boolean
  onStart: (job: StartJob) => void
  onCancel: () => void
}) {
  const [productId, setProductId] = useState('')
  const [label, setLabel] = useState('')
  const [hours, setHours] = useState('')
  const [quantity, setQuantity] = useState('1')
  const product = products.find((p) => p.id === productId)
  const parsed = parseHours(hours)
  const units = Math.floor(Number(quantity))
  const ready = parsed !== null && units > 0 && (product || label.trim() !== '')

  function pick(id: string) {
    setProductId(id)
    const last = products.find((p) => p.id === id)?.last
    if (!last) return
    setHours(hoursField(Math.round(last.hours * 10) / 10))
    setQuantity(String(last.quantity))
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!ready) return
    onStart({
      printerId,
      productId: product?.id ?? null,
      label: product?.name ?? label.trim(),
      hours: parsed,
      quantity: units,
    })
  }

  return (
    <form className="mq-manual" onSubmit={submit}>
      <label>
        Qué se imprime
        <select
          className="input"
          value={productId}
          onChange={(e) => pick(e.target.value)}
        >
          <option value="">Otra cosa (sin stock)</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {!product && (
        <label>
          Nombre
          <input
            className="input"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
        </label>
      )}
      <div className="mq-manual__row">
        <label>
          Horas
          <input
            className="input"
            inputMode="decimal"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
          />
        </label>
        {product && (
          <label>
            Unidades
            <input
              className="input"
              type="number"
              min={1}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </label>
        )}
      </div>
      <div className="mq-actions">
        <button
          type="submit"
          className="btn btn--primary btn--sm"
          disabled={!ready || busy}
        >
          Empezar
        </button>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={onCancel}
        >
          Cancelar
        </button>
      </div>
    </form>
  )
}
