import { useEffect, useState, type FormEvent } from 'react'
import Icon from '@/components/Icon'
import { useOperator } from '@/features/operators/operator-context'
import { parseMoney } from '@/features/orders/orderDraft'
import { pesos } from '@/features/sales/sales'
import '@/features/orders/order-modal.css'
import './cash.css'
import {
  accountLabel,
  differenceTone,
  type AccountMethod,
  type CashCount,
  type CashExpected,
} from './cash'
import { registerCashCount } from './cash.api'

export interface CashCountSheetProps {
  open: boolean
  method: AccountMethod
  expected: CashExpected | null
  onClose: () => void
  onSaved: () => void
}

// Corte de una cuenta: se cuenta el saldo y el sistema guarda esperado y diferencia.
export default function CashCountSheet({
  open,
  method,
  expected,
  onClose,
  onSaved,
}: CashCountSheetProps) {
  const { current } = useOperator()
  const [counted, setCounted] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState<CashCount | null>(null)

  useEffect(() => {
    if (!open) return
    setCounted('')
    setNote('')
    setError(null)
    setSaved(null)
  }, [open])

  if (!open) return null

  async function submit(e: FormEvent) {
    e.preventDefault()
    const n = parseMoney(counted)
    if (n === null || Number.isNaN(n) || n < 0) {
      setError('Escribí cuánto contaste')
      return
    }
    setSaving(true)
    setError(null)
    try {
      setSaved(await registerCashCount(n, current?.id ?? null, note, method))
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo guardar el corte.',
      )
    } finally {
      setSaving(false)
    }
  }

  const tone = saved ? differenceTone(saved.difference) : null
  const label = accountLabel(method)
  const countedLabel =
    method === 'cash' ? 'Efectivo contado' : `Saldo contado en ${label}`

  return (
    <div
      className="omodal"
      role="dialog"
      aria-modal="true"
      aria-label="Hacer corte"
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
            <h2 className="omodal__title">Hacer corte · {label}</h2>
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
            <p className="cash-expected">
              <span className="muted">Debería haber</span>
              <strong className="num">{pesos(expected?.expected ?? 0)}</strong>
            </p>
            {saved ? (
              <p className={`cash-diff cash-diff--${tone}`}>
                {tone === 'ok'
                  ? 'Cierra justo.'
                  : tone === 'short'
                    ? `Faltan ${pesos(-saved.difference)}`
                    : `Sobran ${pesos(saved.difference)}`}
              </p>
            ) : (
              <>
                <label className="field-label" htmlFor="cash-counted">
                  {countedLabel}
                </label>
                <input
                  id="cash-counted"
                  className="input"
                  inputMode="decimal"
                  autoFocus
                  value={counted}
                  onChange={(e) => setCounted(e.target.value)}
                />
                <label className="field-label" htmlFor="cash-note">
                  Nota (opcional)
                </label>
                <input
                  id="cash-note"
                  className="input"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </>
            )}
          </section>
        </div>

        <footer className="omodal__foot">
          {error && (
            <p className="banner banner--error" role="alert">
              {error}
            </p>
          )}
          <div className="omodal__actions">
            {saved ? (
              <button
                type="button"
                className="btn btn--primary"
                onClick={onSaved}
              >
                Listo
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={onClose}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn btn--primary"
                  disabled={saving || !current}
                >
                  {saving ? 'Guardando…' : 'Guardar corte'}
                </button>
              </>
            )}
          </div>
        </footer>
      </form>
    </div>
  )
}
