import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '@/components/Icon'
import { listFamilies, listProductPrices } from '@/features/mercadolibre/ml.api'
import { pesos } from '@/features/sales/sales'
import { qrMatrix, qrPath } from '@/features/tools/qr'
import {
  clampCopies,
  expandLabels,
  LABEL_SIZES,
  LAYOUT_LABELS,
  pageCss,
  productUrl,
  type LabelLayout,
  type LabelProduct,
} from './labels'
import './labels.css'

const QR_MARGIN = 1

function Qr({ text }: { text: string }) {
  const { side, d } = useMemo(() => {
    const m = qrMatrix(text, 'M')
    return { side: m.size + QR_MARGIN * 2, d: qrPath(m, QR_MARGIN) }
  }, [text])
  return (
    <svg
      className="lbl__qr"
      viewBox={`0 0 ${side} ${side}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="Código QR del producto"
    >
      <path fill="#000" d={d} />
    </svg>
  )
}

// Etiquetas para pegar en los productos del local: precio y QR a la tienda.
export default function LabelsPage() {
  const [products, setProducts] = useState<LabelProduct[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [query, setQuery] = useState('')
  const [copies, setCopies] = useState<Record<string, number>>({})
  const [sizeId, setSizeId] = useState(LABEL_SIZES[1].id)
  const [layout, setLayout] = useState<LabelLayout>('hoja')

  useEffect(() => {
    Promise.all([listFamilies(), listProductPrices()])
      .then(([families, prices]) => {
        const price = new Map(
          prices.map((p) => [p.product_id, p.price_efectivo]),
        )
        const out: LabelProduct[] = []
        for (const f of families)
          for (const it of f.shop_family_products) {
            const p = it.products
            if (!p || !p.active) continue
            const value = price.get(p.id)
            if (value == null || !(value > 0)) continue
            out.push({
              productId: p.id,
              name: p.name,
              slug: f.slug,
              price: value,
            })
          }
        out.sort((a, b) => a.name.localeCompare(b.name, 'es'))
        setProducts(out)
        setStatus('ready')
      })
      .catch(() => setStatus('error'))
  }, [])

  const size = LABEL_SIZES.find((s) => s.id === sizeId) ?? LABEL_SIZES[1]
  const needle = query.trim().toLowerCase()
  const shown = products.filter(
    (p) => !needle || p.name.toLowerCase().includes(needle),
  )
  const labels = useMemo(
    () =>
      expandLabels(
        products
          .filter((p) => (copies[p.productId] ?? 0) > 0)
          .map((p) => ({ product: p, copies: copies[p.productId] })),
      ),
    [products, copies],
  )

  function setCount(id: string, raw: string) {
    const n = raw.trim() === '' ? 0 : clampCopies(Number(raw))
    setCopies((c) => ({ ...c, [id]: n }))
  }

  return (
    <section className="page lbl-page">
      <style>{pageCss(layout, size)}</style>
      <div className="page-head lbl-noprint">
        <div className="page-head__main">
          <Link to="/admin/productos" className="back">
            <Icon name="back" size={18} />
            Productos
          </Link>
          <h1 className="page-title">Etiquetas</h1>
          <p className="muted">
            Precio en el local y un QR que lleva a la tienda. Elegí cuántas
            querés de cada producto e imprimí.
          </p>
        </div>
        <div className="page-head__actions">
          <button
            type="button"
            className="btn btn--primary"
            disabled={labels.length === 0}
            onClick={() => window.print()}
          >
            <Icon name="download" size={18} />
            {labels.length === 0
              ? 'Imprimir'
              : `Imprimir ${labels.length} etiqueta${labels.length === 1 ? '' : 's'}`}
          </button>
        </div>
      </div>

      <div className="card lbl-noprint lbl__opts">
        <label>
          <span className="field-label">Tamaño</span>
          <select
            className="input"
            aria-label="Tamaño de la etiqueta"
            value={sizeId}
            onChange={(e) => setSizeId(e.target.value)}
          >
            {LABEL_SIZES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="field-label">Papel</span>
          <select
            className="input"
            aria-label="Tipo de papel"
            value={layout}
            onChange={(e) => setLayout(e.target.value as LabelLayout)}
          >
            {(Object.keys(LAYOUT_LABELS) as LabelLayout[]).map((k) => (
              <option key={k} value={k}>
                {LAYOUT_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="orders-search lbl__search">
          <Icon name="search" size={18} />
          <input
            type="search"
            placeholder="Buscar producto"
            aria-label="Buscar producto"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>

      {status === 'error' && (
        <p className="banner banner--error lbl-noprint" role="alert">
          No se pudieron cargar los productos.
        </p>
      )}

      <ul className="lbl__pick lbl-noprint">
        {shown.map((p) => (
          <li key={p.productId}>
            <span className="lbl__pick-name">{p.name}</span>
            <span className="num">{pesos(p.price)}</span>
            <input
              className="input num"
              type="number"
              min="0"
              max="99"
              inputMode="numeric"
              placeholder="0"
              aria-label={`Etiquetas de ${p.name}`}
              value={copies[p.productId] ?? ''}
              onChange={(e) => setCount(p.productId, e.target.value)}
            />
          </li>
        ))}
      </ul>
      {status === 'ready' && shown.length === 0 && (
        <p className="muted lbl-noprint">No hay productos con ese nombre.</p>
      )}

      {labels.length > 0 && (
        <>
          <h2 className="card__title lbl-noprint">Vista previa</h2>
          <div
            className={`lbl__sheet lbl__sheet--${layout}`}
            style={
              {
                '--lbl-w': `${size.width}mm`,
                '--lbl-h': `${size.height}mm`,
              } as React.CSSProperties
            }
          >
            {labels.map((p, i) => (
              <div className="lbl" key={`${p.productId}-${i}`}>
                <div className="lbl__text">
                  <span className="lbl__name">{p.name}</span>
                  <span className="lbl__price">{pesos(p.price)}</span>
                  <span className="lbl__web">global3d.com.ar</span>
                </div>
                <Qr text={productUrl(p.slug)} />
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
