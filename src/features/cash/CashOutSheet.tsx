import { useEffect, useState, type FormEvent } from 'react'
import Icon from '@/components/Icon'
import { useOperator } from '@/features/operators/operator-context'
import { parseMoney } from '@/features/orders/orderDraft'
import { pesos } from '@/features/sales/sales'
import '@/features/orders/order-modal.css'
import './cash.css'
import { MOVEMENT_KIND_LABELS, type CashEntry, type MovementKind } from './cash'
import { registerCashMovement } from './cash.api'

export interface CashOutSheetProps {
  open: boolean
  // Ingresos del período: una devolución puede apuntar a uno de ellos.
  entries: readonly CashEntry[]
  onClose: () => void
  onSaved: () => void
}

const KINDS: MovementKind[] = ['expense', 'withdrawal', 'refund']

// Salida de efectivo: gasto, retiro o devolución, siempre con motivo.
export default function CashOutSheet({
  open,
  entries,
  onClose,
  onSaved,
}: CashOutSheetProps) {
  const { current } = useOperator()
  const [kind, setKind] = useState<MovementKind>('expense')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [ref, setRef] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setKind('expense')
    setAmount('')
    setReason('')
    setRef('')
    setErrors([])
  }, [open])

  if (!open) return null

  const refundable = entries.filter((e) => e.source !== 'filament')

  async function submit(e: FormEvent) {
    e.preventDefault()
    const n = parseMoney(amount)
    const errs: string[] = []
    if (n === null || Number.isNaN(n) || n <= 0)
      errs.push('Escribí el monto que sale')
    if (!reason.trim()) errs.push('Escribí el motivo')
    setErrors(errs)
    if (errs.length > 0) return
    const picked =
      kind === 'refund'
        ? refundable.find((x) => `${x.source}:${x.ref_id}` === ref)
        : undefined
    setSaving(true)
    try {
      await registerCashMovement(
        {
          kind,
          amount: n as number,
          reason: reason.trim(),
          orderId: picked?.source === 'order_payment' ? picked.order_id : null,
          saleId: picked?.source === 'sale' ? picked.ref_id : null,
        },
        current?.id ?? null,
      )
      onSaved()
    } catch (err) {
      setErrors([
        err instanceof Error ? err.message : 'No se pudo guardar la salida.',
      ])
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="omodal"
      role="dialog"
      aria-modal="true"
      aria-label="Salida de efectivo"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
    >
      <button
        type="button"
        className="omodal__scrim"
        aria-label="Cerrar"
        tabIndex={-1}
        onClick={onClose}
      />
      <form
        className="omodal__panel"
        onSubmit={(e) => void submit(e)}
        noValidate
      >
        <header className="omodal__head">
          <div>
            <p className="eyebrow">Caja</p>
            <h2 className="omodal__title">Salida de efectivo</h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Cerrar"
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </header>

        <div className="omodal__body">
          <section className="omodal__section">
            {!current && (
              <p className="banner banner--error">
                Poné tu PIN para usar la caja
              </p>
            )}
            <fieldset className="cash-kinds">
              <legend className="field-label">Tipo</legend>
              {KINDS.map((k) => (
                <label key={k} className="chip">
                  <input
                    type="radio"
                    name="cash-kind"
                    value={k}
                    checked={kind === k}
                    onChange={() => setKind(k)}
                  />{' '}
                  {MOVEMENT_KIND_LABELS[k]}
                </label>
              ))}
            </fieldset>

            {kind === 'refund' && (
              <>
                <label className="field-label" htmlFor="cash-ref">
                  ¿De qué cobro?
                </label>
                <select
                  id="cash-ref"
                  className="input"
                  value={ref}
                  onChange={(e) => setRef(e.target.value)}
                >
                  <option value="">Sin vincular</option>
                  {refundable.map((x) => (
                    <option
                      key={`${x.source}:${x.ref_id}`}
                      value={`${x.source}:${x.ref_id}`}
                    >
                      {x.label} · {pesos(x.amount)}
                    </option>
                  ))}
                </select>
              </>
            )}

            <label className="field-label" htmlFor="cash-amount">
              Monto
            </label>
            <input
              id="cash-amount"
              className="input"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <label className="field-label" htmlFor="cash-reason">
              Motivo
            </label>
            <input
              id="cash-reason"
              className="input"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </section>
        </div>

        <footer className="omodal__foot">
          {errors.length > 0 && (
            <ul className="omodal__err" role="alert">
              {errors.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          )}
          <div className="omodal__actions">
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="submit"
              className="btn btn--primary"
              disabled={saving || !current}
            >
              {saving ? 'Guardando…' : 'Guardar salida'}
            </button>
          </div>
        </footer>
      </form>
    </div>
  )
}
