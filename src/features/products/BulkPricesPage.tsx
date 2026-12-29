import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '@/components/Icon'
import { useToast } from '@/components/useToast'
import { useOperator } from '@/features/operators/operator-context'
import { pesos } from '@/features/sales/sales'
import {
  describeChange,
  parseSigned,
  previewRows,
  ROUNDINGS,
  type BulkMode,
} from './bulkPrice'
import {
  applyPriceChange,
  listPriceChanges,
  revertPriceChange,
  type PriceChange,
} from './bulkPrices.api'
import { listProducts, type ProductRow } from './products.api'
import './products.css'

function when(iso: string): string {
  return new Date(iso).toLocaleString('es-AR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

// Cambiar el precio de muchos productos juntos (+10 %, −$500…), con vista
// previa, historial y deshacer. Solo admin.
export default function BulkPricesPage() {
  const { current, byId } = useOperator()
  const [toast, showToast] = useToast(3500)
  const [products, setProducts] = useState<ProductRow[]>([])
  const [history, setHistory] = useState<PriceChange[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [query, setQuery] = useState('')
  const [onlyActive, setOnlyActive] = useState(true)
  const [mode, setMode] = useState<BulkMode>('pct')
  const [valueText, setValueText] = useState('')
  const [roundTo, setRoundTo] = useState(100)
  const [note, setNote] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    setStatus('loading')
    Promise.all([listProducts(), listPriceChanges()])
      .then(([p, h]) => {
        setProducts(p)
        setHistory(h)
        setStatus('ready')
      })
      .catch(() => setStatus('error'))
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const value = parseSigned(valueText)
  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return previewRows(products, mode, value, roundTo).filter(
      (r) =>
        (!onlyActive || r.active) &&
        (!needle || r.name.toLowerCase().includes(needle)),
    )
  }, [products, mode, value, roundTo, query, onlyActive])

  const chosen = rows.filter((r) => picked.has(r.id) && r.valid)

  function toggle(id: string) {
    setPicked((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function apply() {
    if (!current || value == null || chosen.length === 0) return
    const ok = window.confirm(
      `Vas a cambiar el precio de ${chosen.length} producto${chosen.length === 1 ? '' : 's'} (${describeChange(mode, value)}).\n\n` +
        'Cambia ya mismo el precio de la tienda web y del local. MercadoLibre no se toca hasta que lo apruebes. ' +
        'Podés deshacerlo desde el historial.\n\n¿Aplicar?',
    )
    if (!ok) return
    setBusy(true)
    try {
      const res = await applyPriceChange({
        operatorId: current.id,
        mode,
        value,
        roundTo,
        note,
        items: chosen.map((r) => ({
          product_id: r.id,
          old_price: r.old,
          new_price: r.next,
        })),
      })
      showToast(
        res.skipped > 0
          ? `${res.changed} precios cambiados; ${res.skipped} se saltearon porque cambiaron mientras tanto`
          : `${res.changed} precios cambiados`,
      )
      setPicked(new Set())
      setValueText('')
      setNote('')
      load()
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'No se pudo cambiar')
    } finally {
      setBusy(false)
    }
  }

  async function undo(c: PriceChange) {
    if (!current) return
    if (
      !window.confirm(
        `¿Deshacer el cambio de ${describeChange(c.mode, c.value)} (${c.item_count} productos)? Vuelven al precio anterior los que no se hayan vuelto a cambiar.`,
      )
    )
      return
    setBusy(true)
    try {
      const res = await revertPriceChange(current.id, c.id)
      showToast(
        res.skipped > 0
          ? `${res.reverted} precios vueltos atrás; ${res.skipped} ya habían cambiado`
          : `${res.reverted} precios vueltos atrás`,
      )
      load()
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'No se pudo deshacer')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="page bulk">
      <div className="page-head">
        <div className="page-head__main">
          <Link to="/admin/productos" className="back">
            <Icon name="back" size={18} />
            Productos
          </Link>
          <h1 className="page-title">Cambiar precios en lote</h1>
          <p className="muted">
            Cambia el precio base (el de la tienda web). El de efectivo y el de
            MercadoLibre se recalculan solos, salvo los que tengan precio
            propio.
          </p>
        </div>
      </div>

      {status === 'error' && (
        <p className="banner banner--error" role="alert">
          No se pudieron cargar los productos.{' '}
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={load}
          >
            Reintentar
          </button>
        </p>
      )}

      <div className="card bulk__form">
        <div className="bulk__row">
          <div className="segmented" role="group" aria-label="Tipo de cambio">
            <button
              type="button"
              aria-pressed={mode === 'pct'}
              onClick={() => setMode('pct')}
            >
              Porcentaje
            </button>
            <button
              type="button"
              aria-pressed={mode === 'fijo'}
              onClick={() => setMode('fijo')}
            >
              Monto fijo
            </button>
          </div>
          <label>
            <span className="field-label">
              {mode === 'pct'
                ? 'Porcentaje (ej. 10 o -5)'
                : 'Monto en $ (ej. 500 o -300)'}
            </span>
            <input
              className="input num"
              inputMode="decimal"
              aria-label="Valor del cambio"
              value={valueText}
              onChange={(e) => setValueText(e.target.value)}
            />
          </label>
          <label>
            <span className="field-label">Redondear al más cercano</span>
            <select
              className="input"
              aria-label="Redondeo"
              value={roundTo}
              onChange={(e) => setRoundTo(Number(e.target.value))}
            >
              {ROUNDINGS.map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? 'Sin redondeo' : `$${n}`}
                </option>
              ))}
            </select>
          </label>
          <label className="bulk__note">
            <span className="field-label">Motivo (opcional)</span>
            <input
              className="input"
              placeholder="Ej: aumento del filamento"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        </div>
        {valueText.trim() !== '' && value == null && (
          <p className="pform__err">Ingresá un número, por ejemplo 10 o -5.</p>
        )}
      </div>

      <div className="orders-tools">
        <label className="orders-search">
          <Icon name="search" size={18} />
          <input
            type="search"
            placeholder="Filtrar por nombre"
            aria-label="Filtrar productos"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label className="bulk__check">
          <input
            type="checkbox"
            checked={onlyActive}
            onChange={(e) => setOnlyActive(e.target.checked)}
          />
          Solo activos
        </label>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={() =>
            setPicked((s) => new Set([...s, ...rows.map((r) => r.id)]))
          }
        >
          Elegir los {rows.length} que se ven
        </button>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={() => setPicked(new Set())}
        >
          Ninguno
        </button>
      </div>

      <div className="card bulk__table-wrap">
        <table className="bulk__table">
          <thead>
            <tr>
              <th aria-label="Elegir" />
              <th>Producto</th>
              <th>Antes</th>
              <th>Después</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={picked.has(r.id) ? 'is-picked' : ''}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Elegir ${r.name}`}
                    checked={picked.has(r.id)}
                    onChange={() => toggle(r.id)}
                  />
                </td>
                <td>{r.name}</td>
                <td>{pesos(r.old)}</td>
                <td className={r.valid ? 'bulk__next' : 'muted'}>
                  {value == null ? '—' : r.valid ? pesos(r.next) : 'sin cambio'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {status === 'ready' && rows.length === 0 && (
          <p className="muted">No hay productos con precio para mostrar.</p>
        )}
      </div>

      <div className="bulk__apply">
        <button
          type="button"
          className="btn btn--primary"
          disabled={busy || chosen.length === 0 || value == null}
          onClick={() => void apply()}
        >
          {chosen.length === 0
            ? 'Elegí productos y un valor'
            : `Aplicar a ${chosen.length} producto${chosen.length === 1 ? '' : 's'}`}
        </button>
      </div>

      <div className="card">
        <h2 className="card__title">Últimos cambios</h2>
        {history.length === 0 && (
          <p className="muted">Todavía no hay cambios en lote.</p>
        )}
        <ul className="bulk__history">
          {history.map((c) => (
            <li key={c.id}>
              <span>
                <strong>{describeChange(c.mode, c.value)}</strong> en{' '}
                {c.item_count} producto{c.item_count === 1 ? '' : 's'} ·{' '}
                {when(c.created_at)}
                {c.operator_id ? ` · ${byId(c.operator_id)?.name ?? ''}` : ''}
                {c.note ? ` · ${c.note}` : ''}
              </span>
              {c.reverted_at ? (
                <span className="muted">Deshecho</span>
              ) : (
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  disabled={busy}
                  onClick={() => void undo(c)}
                >
                  Deshacer
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
      {toast}
    </section>
  )
}
