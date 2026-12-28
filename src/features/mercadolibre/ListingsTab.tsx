import { useCallback, useEffect, useMemo, useState } from 'react'
import Icon from '@/components/Icon'
import { useToast } from '@/components/useToast'
import { useOperator } from '@/features/operators/operator-context'
import { parseMoney } from '@/features/orders/orderDraft'
import { pesos } from '@/features/sales/sales'
import {
  channelMargin,
  expectedMl,
  marginLevel,
  listingDiffs,
  listingState,
  LISTING_STATE_LABELS,
  matchesFilter,
  type ListingFilter as Filter,
  type ListingRow,
  type PriceRule,
} from './ml'
import {
  deleteOverride,
  listFamilies,
  listListings,
  listPriceRules,
  listProductPrices,
  saveOverride,
} from './ml.api'

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'todas', label: 'Todas' },
  { id: 'publicadas', label: 'Publicadas' },
  { id: 'sin_publicar', label: 'Sin publicar' },
  { id: 'diferencias', label: 'Con diferencias' },
]

// Cada producto de la tienda con su publicación de ML (una por producto).
export default function ListingsTab() {
  const [rows, setRows] = useState<ListingRow[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [filter, setFilter] = useState<Filter>('todas')
  const [q, setQ] = useState('')
  const { isAdmin } = useOperator()
  const [toast, showToast] = useToast()
  const [mlRule, setMlRule] = useState<PriceRule | null>(null)
  const [editing, setEditing] = useState<{ id: string; value: string } | null>(
    null,
  )

  // Precio propio de ML para un producto (lápiz): vacío vuelve a la regla.
  async function savePrice(r: ListingRow) {
    if (!editing) return
    const raw = editing.value.trim()
    const price = raw === '' ? null : parseMoney(raw)
    if (raw !== '' && (price === null || !(price > 0))) {
      showToast('Ingresá un precio mayor que 0, o dejalo vacío')
      return
    }
    try {
      if (price === null) await deleteOverride(r.productId, 'ml')
      else await saveOverride(r.productId, 'ml', price)
      setEditing(null)
      showToast(price === null ? 'Vuelve a la regla' : 'Precio guardado')
      load()
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'No se pudo guardar')
    }
  }

  const load = useCallback(() => {
    setStatus('loading')
    Promise.all([
      listFamilies(),
      listListings(),
      listProductPrices(),
      listPriceRules(),
    ])
      .then(([families, listings, prices, rules]) => {
        setMlRule(rules.find((x) => x.channel === 'ml') ?? null)
        const byProduct = new Map(
          listings.filter((l) => l.product_id).map((l) => [l.product_id, l]),
        )
        const priceOf = new Map(prices.map((p) => [p.product_id, p]))
        const out: ListingRow[] = []
        for (const f of families) {
          const items = [...f.shop_family_products].sort(
            (a, b) => (a.position ?? 0) - (b.position ?? 0),
          )
          for (const it of items) {
            const p = it.products
            if (!p) continue
            const pr = priceOf.get(p.id)
            const listing = byProduct.get(p.id) ?? null
            const expected = expectedMl(
              p.stock_quantity,
              p.active,
              f.sale_mode,
              f.lead_days,
              p.sell_ml !== false,
            )
            const priceMl = pr?.price_ml ?? 0
            out.push({
              productId: p.id,
              family: f.name,
              name: p.name,
              priceWeb: pr?.price_web ?? 0,
              priceMl,
              mlManual: pr?.ml_manual ?? false,
              sellMl: p.sell_ml !== false,
              unitCost: pr?.unit_cost ?? null,
              stock: Math.max(p.stock_quantity ?? 0, 0),
              expected,
              listing,
              state: listingState(listing),
              diffs: listingDiffs(listing, {
                price: priceMl,
                stock: expected.stock,
              }),
            })
          }
        }
        setRows(out)
        setStatus('ready')
      })
      .catch(() => setStatus('error'))
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const counts = useMemo(() => {
    const c: Record<Filter, number> = {
      todas: rows.length,
      publicadas: 0,
      sin_publicar: 0,
      diferencias: 0,
    }
    for (const r of rows)
      for (const f of ['publicadas', 'sin_publicar', 'diferencias'] as const)
        if (matchesFilter(r, f)) c[f]++
    return c
  }, [rows])

  const needle = q.trim().toLowerCase()
  const shown = rows.filter(
    (r) =>
      matchesFilter(r, filter) &&
      (!needle ||
        r.name.toLowerCase().includes(needle) ||
        r.family.toLowerCase().includes(needle)),
  )

  return (
    <div className="ml-tab">
      <div className="chips" role="group" aria-label="Filtro">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            className="chip"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
          >
            {f.label} ({counts[f.id]})
          </button>
        ))}
      </div>
      <input
        className="input ml-search"
        type="search"
        placeholder="Buscar producto o familia"
        aria-label="Buscar"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />

      {status === 'error' && (
        <p className="banner banner--error" role="alert">
          No se pudieron cargar las publicaciones.{' '}
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={load}
          >
            Reintentar
          </button>
        </p>
      )}
      {status === 'ready' && shown.length === 0 && (
        <p className="muted">No hay productos con este filtro.</p>
      )}

      <ul className="ml-list">
        {shown.map((r) => (
          <li key={r.productId} className="ml-pub">
            <div className="ml-pub__main">
              <span className={`ml-state ml-state--${r.state}`}>
                {LISTING_STATE_LABELS[r.state]}
              </span>
              <strong className="ml-pub__name">{r.name}</strong>
              {r.family !== r.name && (
                <span className="muted ml-pub__family">{r.family}</span>
              )}
              {!r.sellMl && (
                <span className="ml-off">
                  No se vende en ML (tilde apagado)
                </span>
              )}
            </div>
            <dl className="ml-pub__nums">
              <div>
                <dt>Web</dt>
                <dd>{pesos(r.priceWeb)}</dd>
              </div>
              <div>
                <dt>ML{r.mlManual ? ' (manual)' : ''}</dt>
                <dd className="ml-price">
                  {editing?.id === r.productId ? (
                    <span className="ml-edit">
                      <input
                        className="input num"
                        inputMode="decimal"
                        aria-label={`Precio en ML de ${r.name}`}
                        placeholder="Automático"
                        value={editing.value}
                        onChange={(e) =>
                          setEditing({ id: r.productId, value: e.target.value })
                        }
                      />
                      <button
                        type="button"
                        className="btn btn--dark btn--sm"
                        onClick={() => void savePrice(r)}
                      >
                        Guardar
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => setEditing(null)}
                      >
                        Cancelar
                      </button>
                    </span>
                  ) : (
                    <>
                      {pesos(r.priceMl)}
                      {isAdmin && (
                        <button
                          type="button"
                          className="icon-btn ml-pencil"
                          aria-label={`Cambiar el precio en ML de ${r.name}`}
                          title="Precio propio en ML (vacío = regla)"
                          onClick={() =>
                            setEditing({
                              id: r.productId,
                              value: r.mlManual ? String(r.priceMl) : '',
                            })
                          }
                        >
                          <Icon name="edit" size={14} />
                        </button>
                      )}
                    </>
                  )}
                  {r.diffs.includes('precio') &&
                    r.listing?.ml_price != null && (
                      <span className="ml-diff">
                        publicado {pesos(r.listing.ml_price)}
                      </span>
                    )}
                </dd>
              </div>
              <div>
                <dt>Stock en ML</dt>
                <dd>
                  {r.expected.stock}
                  {r.expected.leadDays
                    ? ` · se fabrica en ${r.expected.leadDays} días`
                    : ''}
                  {r.diffs.includes('stock') && r.listing?.ml_stock != null && (
                    <span className="ml-diff">
                      publicado {r.listing.ml_stock}
                    </span>
                  )}
                </dd>
              </div>
              {(() => {
                const m = channelMargin(
                  r.priceMl,
                  r.unitCost,
                  mlRule ?? undefined,
                )
                const level = marginLevel(m)
                return (
                  <div>
                    <dt>Te queda en ML</dt>
                    <dd className={`ml-margin ml-margin--${level}`}>
                      {m
                        ? `${pesos(Math.round(m.amount))} (${Math.round(m.pct)}%)`
                        : 'Cargá el costo'}
                    </dd>
                  </div>
                )
              })()}
            </dl>
            {r.listing?.permalink && (
              <a
                className="ml-pub__link"
                href={r.listing.permalink}
                target="_blank"
                rel="noreferrer"
              >
                Ver en ML <Icon name="external" size={14} />
              </a>
            )}
          </li>
        ))}
      </ul>
      {status === 'ready' && counts.diferencias > 0 && (
        <p className="muted ml-note">
          Estas diferencias solo se informan: MercadoLibre no se modifica hasta
          que lo apruebes. Para corregirlas, pedíselo al director: “corregí las
          diferencias”.
        </p>
      )}
      {toast}
    </div>
  )
}
